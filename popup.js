(function() {
  'use strict';

  const PopupController = {
    currentTab: null,
    screenshots: [],
    isRunning: false,
    isPaused: false,
    isStopped: false,
    currentIndex: 0,
    totalCount: 0,
    startTime: 0,
    retryCount: 0,

    elements: {},

    specialUrls: [
      'chrome://',
      'chrome-search://',
      'chrome-extension://',
      'edge://',
      'about:',
      'chrome.google.com/webstore'
    ],

    init() {
      console.log('MultiScreenshot Popup initialized');
      this.cacheElements();
      this.setupEventListeners();
      this.loadSettings();
      this.setupMessageListeners();
      this.setupGlobalErrorHandlers();
    },

    cacheElements() {
      this.elements = {
        screenshotBtn: document.getElementById('screenshotBtn'),
        screenshotBtnRunning: document.getElementById('screenshotBtnRunning'),
        pauseBtn: document.getElementById('pauseBtn'),
        stopBtn: document.getElementById('stopBtn'),
        mainBtnGroup: document.getElementById('mainBtnGroup'),
        runningControls: document.getElementById('runningControls'),
        progressSection: document.getElementById('progressSection'),
        progressIndicator: document.getElementById('progressIndicator'),
        progressStatus: document.getElementById('progressStatus'),
        progressCount: document.getElementById('progressCount'),
        progressFill: document.getElementById('progressFill'),
        runningStatus: document.getElementById('runningStatus'),
        
        loopCount: document.getElementById('loopCount'),
        loopUntilEnd: document.getElementById('loopUntilEnd'),
        screenshotInterval: document.getElementById('screenshotInterval'),
        enableRetry: document.getElementById('enableRetry'),
        maxRetries: document.getElementById('maxRetries'),
        retrySettings: document.getElementById('retrySettings'),
        
        nextButtonSelector: document.getElementById('nextButtonSelector'),
        endElementSelector: document.getElementById('endElementSelector'),
        nextButtonPick: document.getElementById('nextButtonPick'),
        endElementPick: document.getElementById('endElementPick'),
        
        imageFormat: document.getElementById('imageFormat'),
        compressionQuality: document.getElementById('compressionQuality'),
        qualityValue: document.getElementById('qualityValue'),
        mergeLongImage: document.getElementById('mergeLongImage'),
        enableCompression: document.getElementById('enableCompression'),
        
        settingsBtn: document.getElementById('settingsBtn'),
        helpBtn: document.getElementById('helpBtn'),
        statusMessage: document.getElementById('statusMessage')
      };
    },

    setupEventListeners() {
      this.elements.screenshotBtn.addEventListener('click', () => this.startScreenshot());
      this.elements.pauseBtn.addEventListener('click', () => this.togglePause());
      this.elements.stopBtn.addEventListener('click', () => this.stopScreenshot());
      
      this.elements.nextButtonPick.addEventListener('click', () => this.startElementCapture('nextButton'));
      this.elements.endElementPick.addEventListener('click', () => this.startElementCapture('endElement'));
      
      this.elements.enableRetry.addEventListener('change', (e) => {
        this.elements.retrySettings.style.display = e.target.checked ? 'block' : 'none';
        this.saveSettings();
      });
      
      this.elements.compressionQuality.addEventListener('input', (e) => {
        this.elements.qualityValue.textContent = e.target.value + '%';
      });
      
      const autoSaveInputs = [
        'loopCount', 'loopUntilEnd', 'screenshotInterval', 
        'enableRetry', 'maxRetries', 'nextButtonSelector',
        'endElementSelector', 'imageFormat', 'compressionQuality',
        'mergeLongImage', 'enableCompression'
      ];
      
      autoSaveInputs.forEach(id => {
        const el = this.elements[id];
        if (el) {
          const eventType = el.type === 'checkbox' ? 'change' : 'input';
          el.addEventListener(eventType, () => this.saveSettings());
        }
      });
      
      this.elements.settingsBtn.addEventListener('click', () => {
        chrome.tabs.create({ url: 'chrome://settings/downloads' });
      });
      
      this.elements.helpBtn.addEventListener('click', () => {
        const extensionUrl = chrome.runtime.getURL('downloadHelp.html');
        chrome.windows.create({
          url: extensionUrl,
          type: 'popup',
          width: 800,
          height: 600
        });
      });
    },

    setupMessageListeners() {
      chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        console.log('Popup received message:', request.action);
        
        try {
          switch (request.action) {
            case 'setSelector':
              this.handleSelectorReceived(request.selector, request.selectorType);
              sendResponse({ status: 'ok' });
              break;
            case 'nextButtonNotFound':
              this.showToast(request.message, 'error');
              sendResponse({ status: 'ok' });
              break;
            case 'taskStarted':
            case 'taskPaused':
            case 'taskResumed':
            case 'taskStopped':
              sendResponse({ status: 'ok' });
              break;
            default:
              sendResponse({ error: 'Unknown action' });
          }
        } catch (error) {
          console.error('Popup message handler error:', error);
          sendResponse({ error: error.message });
        }
        
        return true;
      });
    },

    setupGlobalErrorHandlers() {
      window.addEventListener('error', (event) => {
        console.error('Popup global error:', event.error);
        this.showToast('发生错误，请重试', 'error');
        event.preventDefault();
      });

      window.addEventListener('unhandledrejection', (event) => {
        console.error('Popup unhandled rejection:', event.reason);
        this.showToast('操作失败，请重试', 'error');
        event.preventDefault();
      });
    },

    isSpecialUrl(url) {
      return this.specialUrls.some(prefix => url.toLowerCase().includes(prefix.toLowerCase()));
    },

    getSettings() {
      return {
        loopCount: parseInt(this.elements.loopCount.value) || 2,
        loopUntilEnd: this.elements.loopUntilEnd.checked,
        screenshotInterval: parseInt(this.elements.screenshotInterval.value) || 2000,
        enableRetry: this.elements.enableRetry.checked,
        maxRetries: parseInt(this.elements.maxRetries.value) || 3,
        nextButtonSelector: this.elements.nextButtonSelector.value.trim(),
        endElementSelector: this.elements.endElementSelector.value.trim(),
        imageFormat: this.elements.imageFormat.value,
        compressionQuality: parseInt(this.elements.compressionQuality.value) / 100,
        mergeLongImage: this.elements.mergeLongImage.checked,
        enableCompression: this.elements.enableCompression.checked
      };
    },

    saveSettings() {
      const settings = this.getSettings();
      ScreenshotUtils.Storage.set('multiScreenshotSettings', settings);
      console.log('Settings saved:', settings);
    },

    loadSettings() {
      const settings = ScreenshotUtils.Storage.get('multiScreenshotSettings', null);
      if (!settings) {
        console.log('No saved settings found, using defaults');
        return;
      }

      console.log('Loaded settings:', settings);
      
      if (settings.loopCount !== undefined) this.elements.loopCount.value = settings.loopCount;
      if (settings.loopUntilEnd !== undefined) this.elements.loopUntilEnd.checked = settings.loopUntilEnd;
      if (settings.screenshotInterval !== undefined) this.elements.screenshotInterval.value = settings.screenshotInterval;
      if (settings.enableRetry !== undefined) {
        this.elements.enableRetry.checked = settings.enableRetry;
        this.elements.retrySettings.style.display = settings.enableRetry ? 'block' : 'none';
      }
      if (settings.maxRetries !== undefined) this.elements.maxRetries.value = settings.maxRetries;
      if (settings.nextButtonSelector !== undefined) this.elements.nextButtonSelector.value = settings.nextButtonSelector;
      if (settings.endElementSelector !== undefined) this.elements.endElementSelector.value = settings.endElementSelector;
      if (settings.imageFormat !== undefined) this.elements.imageFormat.value = settings.imageFormat;
      if (settings.compressionQuality !== undefined) {
        const qualityPercent = Math.round(settings.compressionQuality * 100);
        this.elements.compressionQuality.value = qualityPercent;
        this.elements.qualityValue.textContent = qualityPercent + '%';
      }
      if (settings.mergeLongImage !== undefined) this.elements.mergeLongImage.checked = settings.mergeLongImage;
      if (settings.enableCompression !== undefined) this.elements.enableCompression.checked = settings.enableCompression;
    },

    handleSelectorReceived(selector, selectorType) {
      const inputElement = selectorType === 'endElement' 
        ? this.elements.endElementSelector 
        : this.elements.nextButtonSelector;
      
      if (inputElement) {
        inputElement.value = selector;
        this.saveSettings();
        this.showToast(`选择器已捕获: ${this.truncateSelector(selector, 40)}`, 'success');
      }
    },

    truncateSelector(selector, maxLength) {
      if (selector.length <= maxLength) return selector;
      return selector.substring(0, maxLength - 3) + '...';
    },

    async startElementCapture(selectorType) {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const tab = tabs[0];
      
      if (!tab) {
        this.showToast('无法获取当前标签页', 'error');
        return;
      }

      if (this.isSpecialUrl(tab.url)) {
        this.showToast('当前页面不支持元素拾取', 'warning');
        return;
      }

      try {
        await chrome.tabs.sendMessage(tab.id, {
          action: 'startElementCapture',
          selectorType: selectorType
        });

        this.showToast('请在页面上点击目标元素（按 ESC 取消）', 'info');
        window.close();
      } catch (error) {
        console.error('Failed to start element capture:', error);
        
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content.js', 'content.css']
          });
          
          await chrome.tabs.sendMessage(tab.id, {
            action: 'startElementCapture',
            selectorType: selectorType
          });
          
          this.showToast('请在页面上点击目标元素（按 ESC 取消）', 'info');
          window.close();
        } catch (injectError) {
          console.error('Failed to inject content script:', injectError);
          this.showToast('无法在当前页面操作，请尝试其他页面', 'error');
        }
      }
    },

    async startScreenshot() {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const tab = tabs[0];
      
      if (!tab) {
        this.showToast('无法获取当前标签页', 'error');
        return;
      }

      if (this.isSpecialUrl(tab.url)) {
        this.showToast('当前页面不支持截图，请尝试其他页面', 'warning');
        return;
      }

      const settings = this.getSettings();
      
      if (!settings.loopUntilEnd && !settings.nextButtonSelector && settings.loopCount > 1) {
        this.showToast('请设置下一页按钮选择器', 'warning');
        return;
      }

      this.currentTab = tab;
      this.screenshots = [];
      this.isRunning = true;
      this.isPaused = false;
      this.isStopped = false;
      this.currentIndex = 1;
      this.retryCount = 0;
      this.startTime = Date.now();
      
      this.totalCount = settings.loopUntilEnd ? 0 : settings.loopCount;
      
      this.updateUIForRunning(true);
      this.updateProgress(0, this.totalCount, '开始截图...');

      console.log('Starting screenshot with settings:', settings);
      
      try {
        await this.runScreenshotLoop(tab, settings);
      } catch (error) {
        console.error('Screenshot error:', error);
        this.showToast('截图过程中发生错误: ' + error.message, 'error');
        this.updateUIForRunning(false);
      }
    },

    async runScreenshotLoop(tab, settings) {
      const takeScreenshotWithRetry = async () => {
        const maxRetries = settings.enableRetry ? settings.maxRetries : 1;
        
        for (let attempt = 0; attempt < maxRetries; attempt++) {
          try {
            const dataUrl = await this.takeSingleScreenshot(tab);
            
            if (!dataUrl || dataUrl.length < 100) {
              throw new Error('截图数据为空');
            }
            
            let processedDataUrl = dataUrl;
            if (settings.enableCompression && settings.compressionQuality < 1) {
              processedDataUrl = await ScreenshotUtils.compressImage(
                dataUrl, 
                settings.compressionQuality
              );
            }
            
            if (settings.imageFormat === 'jpg') {
              processedDataUrl = await this.convertToJpg(processedDataUrl, settings.compressionQuality);
            }
            
            this.screenshots.push(processedDataUrl);
            
            const filename = ScreenshotUtils.generateFilename(
              tab.title,
              this.currentIndex,
              settings.imageFormat
            );
            
            await this.downloadScreenshot(processedDataUrl, filename);
            
            this.updateProgress(this.currentIndex, this.totalCount, `已截图 ${this.currentIndex} 页`);
            
            return { success: true };
          } catch (error) {
            console.error(`Screenshot attempt ${attempt + 1} failed:`, error);
            if (attempt === maxRetries - 1) {
              throw error;
            }
            await ScreenshotUtils.sleep(500 * (attempt + 1));
          }
        }
      };

      await takeScreenshotWithRetry();
      
      if (this.isStopped) {
        await this.finishScreenshot(settings);
        return;
      }

      while (true) {
        if (this.isStopped) break;
        
        while (this.isPaused && !this.isStopped) {
          await ScreenshotUtils.sleep(100);
        }
        
        if (this.isStopped) break;

        if (settings.loopUntilEnd) {
          const isEnd = await this.checkIfEnd(tab, settings.endElementSelector);
          if (isEnd) {
            console.log('Reached end element, stopping');
            break;
          }
        } else {
          if (this.currentIndex >= this.totalCount) {
            break;
          }
        }

        if (settings.nextButtonSelector) {
          const clickResult = await this.clickNextButton(tab, settings.nextButtonSelector);
          if (!clickResult.success) {
            this.showToast('翻页失败: ' + (clickResult.error || '未知错误'), 'error');
            break;
          }
        }

        await ScreenshotUtils.sleep(settings.screenshotInterval);
        
        await this.waitForPageLoad(tab);

        this.currentIndex++;
        
        if (this.isStopped) break;
        
        await takeScreenshotWithRetry();
      }

      await this.finishScreenshot(settings);
    },

    async takeSingleScreenshot(tab) {
      return new Promise((resolve, reject) => {
        chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }, (dataUrl) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          
          if (!dataUrl || dataUrl.length < 100) {
            reject(new Error('截图数据为空'));
            return;
          }
          
          resolve(dataUrl);
        });
      });
    },

    async convertToJpg(dataUrl, quality) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          
          canvas.width = img.width;
          canvas.height = img.height;
          
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0);
          
          const jpgDataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve(jpgDataUrl);
        };
        img.onerror = reject;
        img.src = dataUrl;
      });
    },

    dataUrlToBlob(dataUrl) {
      const parts = dataUrl.split(';base64,');
      const contentType = parts[0].split(':')[1];
      const raw = atob(parts[1]);
      const rawLength = raw.length;
      const uInt8Array = new Uint8Array(rawLength);
      
      for (let i = 0; i < rawLength; ++i) {
        uInt8Array[i] = raw.charCodeAt(i);
      }
      
      return new Blob([uInt8Array], { type: contentType });
    },

    async downloadScreenshot(dataUrl, filename) {
      console.log('Downloading:', filename);
      
      try {
        const blob = this.dataUrlToBlob(dataUrl);
        const url = URL.createObjectURL(blob);
        
        await new Promise((resolve, reject) => {
          chrome.downloads.download({
            url: url,
            filename: filename,
            saveAs: false
          }, (downloadId) => {
            if (chrome.runtime.lastError) {
              console.error('Chrome download error:', chrome.runtime.lastError);
              reject(new Error(chrome.runtime.lastError.message));
            } else {
              console.log('Download started with ID:', downloadId);
              resolve(downloadId);
            }
          });
        });
        
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        return { success: true };
        
      } catch (error) {
        console.warn('Chrome downloads API failed, using fallback:', error);
        return this.fallbackDownload(dataUrl, filename);
      }
    },

    async fallbackDownload(dataUrl, filename) {
      console.log('Using fallback download method');
      
      return new Promise((resolve) => {
        const link = document.createElement('a');
        link.download = filename;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        setTimeout(resolve, 200);
      });
    },

    async checkIfEnd(tab, endElementSelector) {
      if (!endElementSelector) return false;
      
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (selector) => {
            try {
              const endElement = document.querySelector(selector);
              return endElement !== null;
            } catch (e) {
              console.error('Selector error:', e);
              return false;
            }
          },
          args: [endElementSelector]
        });
        
        return results && results[0] && results[0].result === true;
      } catch (error) {
        console.error('Check end element error:', error);
        return false;
      }
    },

    async clickNextButton(tab, nextButtonSelector) {
      if (!nextButtonSelector) {
        return { success: false, error: '未设置下一页按钮选择器' };
      }

      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (selector) => {
            try {
              const nextButton = document.querySelector(selector);
              if (nextButton) {
                const clickEvent = new MouseEvent('click', {
                  bubbles: true,
                  cancelable: true,
                  view: window
                });
                nextButton.dispatchEvent(clickEvent);
                
                if (typeof nextButton.click === 'function') {
                  nextButton.click();
                }
                
                console.log('Clicked next button');
                return { success: true };
              } else {
                console.error('Next button not found:', selector);
                return { success: false, error: '未找到下一页按钮' };
              }
            } catch (e) {
              console.error('Click error:', e);
              return { success: false, error: e.message };
            }
          },
          args: [nextButtonSelector]
        });
        
        return results && results[0] && results[0].result 
          ? results[0].result 
          : { success: false, error: '执行失败' };
      } catch (error) {
        console.error('Click next button error:', error);
        
        if (error.message && error.message.includes('cannot be scripted')) {
          return { success: false, error: '当前页面不支持脚本操作' };
        }
        
        return { success: false, error: error.message };
      }
    },

    async waitForPageLoad(tab) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (timeout) => {
            return new Promise((resolve) => {
              const checkReady = () => {
                if (document.readyState === 'complete') {
                  resolve(true);
                  return;
                }
                setTimeout(checkReady, 100);
              };
              checkReady();
              
              setTimeout(() => resolve(true), timeout);
            });
          },
          args: [3000]
        });
      } catch (error) {
        console.warn('Wait for page load error:', error);
      }
    },

    async mergeLongImages(settings) {
      if (this.screenshots.length < 2) {
        return null;
      }

      try {
        return await ScreenshotUtils.mergeLongImages(
          this.screenshots,
          settings.imageFormat,
          settings.compressionQuality
        );
      } catch (error) {
        console.error('Merge long image error:', error);
        throw error;
      }
    },

    async finishScreenshot(settings) {
      this.isRunning = false;
      this.updateUIForRunning(false);
      
      const elapsed = Date.now() - this.startTime;
      const screenshotCount = this.screenshots.length;
      
      if (screenshotCount === 0) {
        this.showToast('没有完成任何截图', 'warning');
        return;
      }

      if (settings.mergeLongImage && screenshotCount > 1) {
        try {
          this.updateProgress(this.currentIndex, this.totalCount, '正在合并长图...');
          this.updateStatus('合并中...');
          
          const mergedDataUrl = await this.mergeLongImages(settings);
          
          if (mergedDataUrl) {
            const mergedFilename = ScreenshotUtils.generateFilename(
              this.currentTab ? this.currentTab.title : 'merged',
              '长图',
              settings.imageFormat,
              Date.now()
            ).replace('_长图_', '_合并长图_');
            
            await this.downloadScreenshot(mergedDataUrl, mergedFilename);
            this.showToast(`已完成 ${screenshotCount} 张截图并生成长图`, 'success');
          } else {
            this.showToast(`已完成 ${screenshotCount} 张截图`, 'success');
          }
        } catch (error) {
          console.error('Merge long image error:', error);
          this.showToast(`已完成 ${screenshotCount} 张截图（长图合并失败）`, 'warning');
        }
      } else {
        this.showToast(`已完成 ${screenshotCount} 张截图`, 'success');
      }

      console.log(`Screenshot finished: ${screenshotCount} images in ${ScreenshotUtils.formatTime(elapsed)}`);
    },

    togglePause() {
      if (!this.isRunning) return;
      
      this.isPaused = !this.isPaused;
      
      if (this.isPaused) {
        this.elements.pauseBtn.innerHTML = '▶️';
        this.elements.pauseBtn.title = '继续';
        this.elements.progressIndicator.classList.add('paused');
        this.updateStatus('已暂停');
        this.showToast('已暂停', 'info');
      } else {
        this.elements.pauseBtn.innerHTML = '⏸️';
        this.elements.pauseBtn.title = '暂停';
        this.elements.progressIndicator.classList.remove('paused');
        this.updateStatus('截图中...');
        this.showToast('已继续', 'info');
      }
    },

    stopScreenshot() {
      if (!this.isRunning) return;
      
      this.isStopped = true;
      this.isPaused = false;
      
      this.showToast('正在停止...', 'warning');
      this.updateStatus('停止中...');
    },

    updateUIForRunning(isRunning) {
      if (isRunning) {
        this.elements.mainBtnGroup.classList.add('hidden');
        this.elements.runningControls.classList.add('active');
        this.elements.progressSection.classList.add('active');
        
        this.elements.pauseBtn.innerHTML = '⏸️';
        this.elements.pauseBtn.title = '暂停';
        this.elements.progressIndicator.classList.remove('paused');
      } else {
        this.elements.mainBtnGroup.classList.remove('hidden');
        this.elements.runningControls.classList.remove('active');
        this.elements.progressSection.classList.remove('active');
      }
    },

    updateProgress(current, total, statusText) {
      const progressText = total > 0 
        ? `${current} / ${total}` 
        : current.toString();
      
      this.elements.progressCount.textContent = progressText;
      this.elements.progressStatus.textContent = statusText || '';
      
      if (total > 0) {
        const percent = Math.min(100, Math.round((current / total) * 100));
        this.elements.progressFill.style.width = percent + '%';
      }
    },

    updateStatus(status) {
      if (this.elements.runningStatus) {
        this.elements.runningStatus.textContent = status;
      }
    },

    showToast(message, type = 'info') {
      ScreenshotUtils.showToast(message, type);
    },

    showStatusMessage(message, type = 'info', duration = 2000) {
      const el = this.elements.statusMessage;
      el.textContent = message;
      el.className = 'status-message ' + type;
      el.classList.add('show');
      
      setTimeout(() => {
        el.classList.remove('show');
      }, duration);
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    PopupController.init();
  });

  window.PopupController = PopupController;
})();
