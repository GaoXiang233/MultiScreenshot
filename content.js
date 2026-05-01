(function() {
  'use strict';

  const ContentScript = {
    isCapturing: false,
    captureOverlay: null,
    captureInteraction: null,
    captureHighlighter: null,
    captureSelectorType: null,

    init() {
      console.log('MultiScreenshot Content Script initialized');
      this.setupMessageListeners();
      this.setupGlobalErrorHandlers();
    },

    setupMessageListeners() {
      chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        console.log('Content received message:', request.action);
        
        try {
          switch (request.action) {
            case 'startElementCapture':
              this.startElementCapture(request.selectorType);
              sendResponse({ status: 'started' });
              break;
            case 'stopElementCapture':
              this.stopElementCapture();
              sendResponse({ status: 'stopped' });
              break;
            case 'checkElementExists':
              const exists = this.checkElementExists(request.selector);
              sendResponse({ exists: exists });
              break;
            case 'clickElement':
              const result = this.clickElement(request.selector);
              sendResponse(result);
              break;
            case 'waitForPageLoad':
              this.waitForPageLoad(request.timeout || 5000)
                .then(() => sendResponse({ loaded: true }))
                .catch(() => sendResponse({ loaded: false, timeout: true }));
              break;
            case 'scrollToElement':
              this.scrollToElement(request.selector);
              sendResponse({ status: 'done' });
              break;
            default:
              sendResponse({ error: 'Unknown action' });
          }
        } catch (error) {
          console.error('Content message handler error:', error);
          sendResponse({ error: error.message });
        }
        
        return true;
      });
    },

    setupGlobalErrorHandlers() {
      window.addEventListener('error', (event) => {
        console.error('Content script error:', event.error);
        event.preventDefault();
      });

      window.addEventListener('unhandledrejection', (event) => {
        console.error('Content script unhandled rejection:', event.reason);
        event.preventDefault();
      });
    },

    startElementCapture(selectorType = 'nextButton') {
      if (this.isCapturing) {
        console.log('Already capturing, stopping first');
        this.stopElementCapture();
      }

      this.isCapturing = true;
      this.captureSelectorType = selectorType;

      this.captureOverlay = document.createElement('div');
      this.captureOverlay.id = 'ms-capture-overlay';
      this.captureOverlay.className = 'ms-capture-overlay';
      document.body.appendChild(this.captureOverlay);

      this.captureInteraction = document.createElement('div');
      this.captureInteraction.id = 'ms-capture-interaction';
      this.captureInteraction.className = 'ms-capture-interaction';
      document.body.appendChild(this.captureInteraction);

      this.captureHighlighter = document.createElement('div');
      this.captureHighlighter.id = 'ms-element-highlighter';
      this.captureHighlighter.className = 'ms-element-highlighter';
      document.body.appendChild(this.captureHighlighter);

      this.setupCaptureEvents();
      console.log('Element capture started for:', selectorType);
    },

    setupCaptureEvents() {
      const handleMouseMove = (e) => {
        if (!this.isCapturing) return;
        
        this.captureInteraction.style.pointerEvents = 'none';
        const element = document.elementFromPoint(e.clientX, e.clientY);
        this.captureInteraction.style.pointerEvents = 'auto';

        if (element && element !== this.captureOverlay && 
            element !== this.captureInteraction && 
            element !== this.captureHighlighter) {
          const rect = element.getBoundingClientRect();
          this.captureHighlighter.style.left = `${rect.left}px`;
          this.captureHighlighter.style.top = `${rect.top}px`;
          this.captureHighlighter.style.width = `${rect.width}px`;
          this.captureHighlighter.style.height = `${rect.height}px`;
          this.captureHighlighter.style.display = 'block';
          this.highlightElementAncestors(element);
        } else {
          this.captureHighlighter.style.display = 'none';
          this.clearElementAncestorsHighlight();
        }
      };

      const handleClick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        
        if (!this.isCapturing) return;

        this.captureInteraction.style.pointerEvents = 'none';
        const element = document.elementFromPoint(e.clientX, e.clientY);
        this.captureInteraction.style.pointerEvents = 'auto';

        if (element && element !== this.captureOverlay && 
            element !== this.captureInteraction && 
            element !== this.captureHighlighter) {
          const cssSelector = this.generateOptimizedSelector(element);
          
          console.log('Captured element:', element);
          console.log('Generated selector:', cssSelector);

          chrome.runtime.sendMessage({
            action: 'setSelector',
            selector: cssSelector,
            selectorType: this.captureSelectorType
          }).catch(err => console.log('Popup not available:', err));

          this.showCaptureSuccess(cssSelector);
        }

        this.stopElementCapture();
      };

      const handleKeyDown = (e) => {
        if (e.key === 'Escape' && this.isCapturing) {
          this.stopElementCapture();
          console.log('Capture cancelled by Escape key');
        }
      };

      this.captureInteraction.addEventListener('mousemove', handleMouseMove);
      this.captureInteraction.addEventListener('click', handleClick);
      document.addEventListener('keydown', handleKeyDown);
    },

    highlightElementAncestors(element) {
      let current = element.parentElement;
      while (current && current !== document.body) {
        current.style.outline = '1px dashed rgba(59, 130, 246, 0.5)';
        current = current.parentElement;
      }
    },

    clearElementAncestorsHighlight() {
      document.querySelectorAll('*').forEach(el => {
        if (el.style.outline && el.style.outline.includes('dashed')) {
          el.style.outline = '';
        }
      });
    },

    stopElementCapture() {
      this.isCapturing = false;
      this.captureSelectorType = null;
      this.clearElementAncestorsHighlight();

      if (this.captureOverlay && this.captureOverlay.parentNode) {
        this.captureOverlay.parentNode.removeChild(this.captureOverlay);
      }
      if (this.captureInteraction && this.captureInteraction.parentNode) {
        this.captureInteraction.parentNode.removeChild(this.captureInteraction);
      }
      if (this.captureHighlighter && this.captureHighlighter.parentNode) {
        this.captureHighlighter.parentNode.removeChild(this.captureHighlighter);
      }

      this.captureOverlay = null;
      this.captureInteraction = null;
      this.captureHighlighter = null;

      console.log('Element capture stopped');
    },

    showCaptureSuccess(selector) {
      const toast = document.createElement('div');
      toast.className = 'ms-toast ms-toast-success';
      toast.innerHTML = `
        <strong>选择器已捕获!</strong><br>
        <small>${this.truncateSelector(selector, 50)}</small>
      `;
      document.body.appendChild(toast);
      
      setTimeout(() => toast.classList.add('ms-toast-show'), 10);
      
      setTimeout(() => {
        toast.classList.remove('ms-toast-show');
        setTimeout(() => toast.remove(), 300);
      }, 3000);
    },

    truncateSelector(selector, maxLength) {
      if (selector.length <= maxLength) return selector;
      return selector.substring(0, maxLength - 3) + '...';
    },

    generateOptimizedSelector(element) {
      if (!element || !element.tagName) return '';

      let selector = element.tagName.toLowerCase();

      if (element.id) {
        const idSelector = `#${CSS.escape(element.id)}`;
        if (document.querySelectorAll(idSelector).length === 1) {
          return idSelector;
        }
      }

      if (element.classList && element.classList.length > 0) {
        const uniqueClasses = Array.from(element.classList).filter(cls => {
          const testSelector = `${selector}.${CSS.escape(cls)}`;
          return document.querySelectorAll(testSelector).length === 1;
        });

        if (uniqueClasses.length > 0) {
          return `${selector}.${CSS.escape(uniqueClasses[0])}`;
        }

        selector += '.' + Array.from(element.classList).slice(0, 3).map(CSS.escape).join('.');
      }

      const dataVAttrs = Array.from(element.attributes)
        .filter(attr => attr.name.startsWith('data-v-'))
        .map(attr => `[${attr.name}]`)
        .join('');
      selector += dataVAttrs;

      const meaningfulAttrs = Array.from(element.attributes)
        .filter(attr => ['name', 'type', 'value', 'placeholder', 'title', 'alt', 'href', 'onclick', 'role', 'aria-label'].includes(attr.name))
        .map(attr => `[${attr.name}="${attr.value.replace(/"/g, '\\"')}"]`)
        .join('');
      selector += meaningfulAttrs;

      if (document.querySelectorAll(selector).length > 1 && element.parentElement) {
        const parentSelector = this.generateOptimizedSelector(element.parentElement);
        if (parentSelector) {
          const combined = `${parentSelector} > ${selector}`;
          if (document.querySelectorAll(combined).length === 1) {
            return combined;
          }
        }
      }

      if (document.querySelectorAll(selector).length > 1) {
        const siblings = element.parentElement ? 
          Array.from(element.parentElement.children).filter(child => 
            child.tagName === element.tagName
          ) : [];
        
        if (siblings.length > 1) {
          const index = siblings.indexOf(element) + 1;
          selector += `:nth-of-type(${index})`;
        }
      }

      return selector;
    },

    checkElementExists(selector) {
      try {
        return document.querySelector(selector) !== null;
      } catch (e) {
        console.error('Invalid selector:', selector, e);
        return false;
      }
    },

    clickElement(selector) {
      try {
        const element = document.querySelector(selector);
        if (element) {
          const clickEvent = new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            view: window
          });
          element.dispatchEvent(clickEvent);
          
          if (typeof element.click === 'function') {
            element.click();
          }
          
          console.log('Clicked element:', selector);
          return { success: true };
        } else {
          console.error('Element not found:', selector);
          return { success: false, error: 'Element not found' };
        }
      } catch (e) {
        console.error('Click error:', e);
        return { success: false, error: e.message };
      }
    },

    waitForPageLoad(timeout = 5000) {
      return new Promise((resolve, reject) => {
        const startTime = Date.now();
        
        const checkReadyState = () => {
          if (document.readyState === 'complete') {
            resolve();
            return;
          }
          
          if (Date.now() - startTime > timeout) {
            reject(new Error('Page load timeout'));
            return;
          }
          
          requestAnimationFrame(checkReadyState);
        };
        
        checkReadyState();
      });
    },

    scrollToElement(selector) {
      try {
        const element = document.querySelector(selector);
        if (element) {
          element.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return true;
        }
      } catch (e) {
        console.error('Scroll error:', e);
      }
      return false;
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => ContentScript.init());
  } else {
    ContentScript.init();
  }
})();
