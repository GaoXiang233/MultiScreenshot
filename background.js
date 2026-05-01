const ScreenshotTaskManager = {
  taskState: {
    isRunning: false,
    isPaused: false,
    isStopped: false,
    currentIndex: 0,
    totalCount: 0,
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
      tabId: null,
      settings: null
    };
  },

  getTaskState() {
    return { ...this.taskState };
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
