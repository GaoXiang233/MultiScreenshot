const ScreenshotTaskManager = {
  taskState: {
    isRunning: false,
    isPaused: false,
    isStopped: false,
    currentIndex: 0,
    totalCount: 0,
    screenshots: [],
    retryCount: 0,
    maxRetries: 3,
    tabId: null,
    settings: null
  },

  init() {
    console.log('MultiScreenshot Background initialized');
    this.setupMessageListeners();
    this.setupDownloadListeners();
  },

  setupMessageListeners() {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      console.log('Background received message:', request.action);
      
      try {
        switch (request.action) {
          case 'startTask':
            this.startTask(request.settings);
            sendResponse({ status: 'started' });
            break;
          case 'pauseTask':
            this.pauseTask();
            sendResponse({ status: 'paused' });
            break;
          case 'resumeTask':
            this.resumeTask();
            sendResponse({ status: 'resumed' });
            break;
          case 'stopTask':
            this.stopTask();
            sendResponse({ status: 'stopped' });
            break;
          case 'getTaskState':
            sendResponse(this.getTaskState());
            break;
          case 'downloadImage':
            this.downloadImage(request.dataUrl, request.filename, request.tabId)
              .then(() => sendResponse({ success: true }))
              .catch(err => sendResponse({ success: false, error: err.message }));
            break;
          case 'mergeLongImage':
            this.mergeLongImage(request.screenshots, request.format, request.quality)
              .then(result => sendResponse({ success: true, dataUrl: result }))
              .catch(err => sendResponse({ success: false, error: err.message }));
            break;
          default:
            sendResponse({ error: 'Unknown action' });
        }
      } catch (error) {
        console.error('Message handler error:', error);
        sendResponse({ error: error.message });
      }
      
      return true;
    });
  },

  setupDownloadListeners() {
    chrome.downloads.onChanged.addListener((delta) => {
      if (delta.state && delta.state.current === 'complete') {
        console.log('Download completed:', delta.id);
      } else if (delta.error) {
        console.error('Download error:', delta.error.current);
      }
    });

    chrome.downloads.onCreated.addListener((downloadItem) => {
      console.log('Download started:', downloadItem.filename);
    });
  },

  startTask(settings) {
    this.resetTaskState();
    this.taskState.isRunning = true;
    this.taskState.settings = settings;
    this.taskState.tabId = settings.tabId;
    
    if (!settings.loopUntilEnd) {
      this.taskState.totalCount = parseInt(settings.loopCount) || 2;
    }
    
    this.notifyPopup({
      action: 'taskStarted',
      state: this.getTaskState()
    });
    
    console.log('Task started with settings:', settings);
  },

  pauseTask() {
    if (this.taskState.isRunning && !this.taskState.isPaused) {
      this.taskState.isPaused = true;
      this.notifyPopup({
        action: 'taskPaused',
        state: this.getTaskState()
      });
      console.log('Task paused');
    }
  },

  resumeTask() {
    if (this.taskState.isPaused) {
      this.taskState.isPaused = false;
      this.notifyPopup({
        action: 'taskResumed',
        state: this.getTaskState()
      });
      console.log('Task resumed');
    }
  },

  stopTask() {
    this.taskState.isStopped = true;
    this.taskState.isRunning = false;
    this.taskState.isPaused = false;
    
    this.notifyPopup({
      action: 'taskStopped',
      state: this.getTaskState()
    });
    
    console.log('Task stopped');
  },

  resetTaskState() {
    this.taskState = {
      isRunning: false,
      isPaused: false,
      isStopped: false,
      currentIndex: 0,
      totalCount: 0,
      screenshots: [],
      retryCount: 0,
      maxRetries: 3,
      tabId: null,
      settings: null
    };
  },

  getTaskState() {
    return { ...this.taskState };
  },

  async downloadImage(dataUrl, filename, tabId) {
    return new Promise((resolve, reject) => {
      const blob = this.dataUrlToBlob(dataUrl);
      const url = URL.createObjectURL(blob);
      
      chrome.downloads.download({
        url: url,
        filename: filename,
        saveAs: false
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          console.error('Download error:', chrome.runtime.lastError);
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          console.log('Download started with ID:', downloadId);
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          resolve(downloadId);
        }
      });
    });
  },

  dataUrlToBlob(dataUrl) {
    const parts = dataUrl.split(';base64,');
    const contentType = parts[0].split(':')[1];
    const raw = window.atob(parts[1]);
    const rawLength = raw.length;
    const uInt8Array = new Uint8Array(rawLength);
    
    for (let i = 0; i < rawLength; ++i) {
      uInt8Array[i] = raw.charCodeAt(i);
    }
    
    return new Blob([uInt8Array], { type: contentType });
  },

  async mergeLongImage(screenshots, format = 'png', quality = 0.9) {
    return new Promise((resolve, reject) => {
      try {
        const canvas = new OffscreenCanvas(1, 1);
        const ctx = canvas.getContext('2d');
        
        const images = [];
        let totalHeight = 0;
        let maxWidth = 0;
        
        const loadPromises = screenshots.map((dataUrl, index) => {
          return new Promise((resolveImg, rejectImg) => {
            const img = new Image();
            img.onload = () => {
              images[index] = img;
              totalHeight += img.height;
              if (img.width > maxWidth) maxWidth = img.width;
              resolveImg();
            };
            img.onerror = rejectImg;
            img.src = dataUrl;
          });
        });
        
        Promise.all(loadPromises).then(() => {
          canvas.width = maxWidth;
          canvas.height = totalHeight;
          
          let currentY = 0;
          images.forEach(img => {
            ctx.drawImage(img, 0, currentY, img.width, img.height);
            currentY += img.height;
          });
          
          const mimeType = format === 'jpg' ? 'image/jpeg' : 'image/png';
          canvas.convertToBlob({ type: mimeType, quality: quality }).then(blob => {
            const reader = new FileReader();
            reader.onloadend = () => {
              resolve(reader.result);
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          }).catch(reject);
        }).catch(reject);
      } catch (error) {
        reject(error);
      }
    });
  },

  notifyPopup(message) {
    chrome.runtime.sendMessage(message).catch(err => {
      console.log('Popup not available:', err.message);
    });
  }
};

self.addEventListener('error', (event) => {
  console.error('Global error:', event.error);
  event.preventDefault();
});

self.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled rejection:', event.reason);
  event.preventDefault();
});

ScreenshotTaskManager.init();
