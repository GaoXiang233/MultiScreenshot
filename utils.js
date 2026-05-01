const ScreenshotUtils = {
  async compressImage(dataUrl, quality = 0.8, maxWidth = null, maxHeight = null) {
    return new Promise((resolve, reject) => {
      try {
        const img = new Image();
        img.onload = () => {
          let width = img.width;
          let height = img.height;

          if (maxWidth && width > maxWidth) {
            const ratio = maxWidth / width;
            width = maxWidth;
            height = height * ratio;
          }
          
          if (maxHeight && height > maxHeight) {
            const ratio = maxHeight / height;
            height = maxHeight;
            width = width * ratio;
          }

          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          
          canvas.width = width;
          canvas.height = height;
          
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          
          ctx.drawImage(img, 0, 0, width, height);
          
          const mimeType = dataUrl.includes('jpeg') ? 'image/jpeg' : 'image/png';
          const compressedDataUrl = canvas.toDataURL(mimeType, quality);
          
          console.log(`Image compressed: ${(dataUrl.length / 1024).toFixed(2)}KB -> ${(compressedDataUrl.length / 1024).toFixed(2)}KB`);
          
          resolve(compressedDataUrl);
        };
        img.onerror = reject;
        img.src = dataUrl;
      } catch (error) {
        reject(error);
      }
    });
  },

  async mergeLongImages(screenshots, format = 'png', quality = 0.9) {
    return new Promise((resolve, reject) => {
      if (!screenshots || screenshots.length === 0) {
        reject(new Error('No screenshots to merge'));
        return;
      }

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

      Promise.all(loadPromises)
        .then(() => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          
          canvas.width = maxWidth;
          canvas.height = totalHeight;
          
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, maxWidth, totalHeight);

          let currentY = 0;
          images.forEach(img => {
            const x = (maxWidth - img.width) / 2;
            ctx.drawImage(img, x, currentY, img.width, img.height);
            currentY += img.height;
          });

          const mimeType = format === 'jpg' ? 'image/jpeg' : 'image/png';
          const mergedDataUrl = canvas.toDataURL(mimeType, quality);
          
          console.log(`Merged ${images.length} images into one long image`);
          resolve(mergedDataUrl);
        })
        .catch(reject);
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

  blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  },

  generateFilename(title, index, format = 'png', timestamp = null) {
    const safeTitle = (title || 'untitled').substring(0, 20).replace(/[\/:*?"<>|]/g, '_');
    const ts = timestamp || new Date().getTime();
    const ext = format === 'jpg' ? 'jpg' : 'png';
    
    return `${safeTitle}_${index}_${ts}.${ext}`;
  },

  validateSelector(selector) {
    if (!selector || typeof selector !== 'string') {
      return { valid: false, error: '选择器不能为空' };
    }
    
    try {
      document.querySelector(selector);
      return { valid: true };
    } catch (e) {
      return { valid: false, error: '选择器语法错误: ' + e.message };
    }
  },

  formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  },

  formatTime(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    
    if (hours > 0) {
      return `${hours}h ${minutes % 60}m`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    } else {
      return `${seconds}s`;
    }
  },

  async sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  },

  async retryOperation(operation, maxRetries = 3, delay = 1000) {
    let lastError;
    
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        const result = await operation();
        return { success: true, result };
      } catch (error) {
        console.warn(`Attempt ${attempt + 1} failed:`, error);
        lastError = error;
        
        if (attempt < maxRetries - 1) {
          await this.sleep(delay * (attempt + 1));
        }
      }
    }
    
    return { success: false, error: lastError };
  },

  debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  },

  throttle(func, limit) {
    let inThrottle;
    return function(...args) {
      if (!inThrottle) {
        func.apply(this, args);
        inThrottle = true;
        setTimeout(() => inThrottle = false, limit);
      }
    };
  },

  deepClone(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    if (obj instanceof Date) return new Date(obj.getTime());
    if (obj instanceof Array) return obj.map(item => this.deepClone(item));
    if (typeof obj === 'object') {
      const clonedObj = {};
      for (const key in obj) {
        if (obj.hasOwnProperty(key)) {
          clonedObj[key] = this.deepClone(obj[key]);
        }
      }
      return clonedObj;
    }
    return obj;
  },

  getRandomId(prefix = 'ms') {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  },

  async waitForCondition(condition, timeout = 10000, interval = 100) {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      if (await condition()) {
        return true;
      }
      await this.sleep(interval);
    }
    
    return false;
  },

  showToast(message, type = 'info', duration = 3000) {
    const existingToast = document.querySelector('.ms-popup-toast');
    if (existingToast) {
      existingToast.remove();
    }

    const toast = document.createElement('div');
    toast.className = `ms-popup-toast ms-popup-toast-${type}`;
    toast.textContent = message;
    
    document.body.appendChild(toast);
    
    requestAnimationFrame(() => {
      toast.classList.add('ms-popup-toast-show');
    });
    
    setTimeout(() => {
      toast.classList.remove('ms-popup-toast-show');
      setTimeout(() => toast.remove(), 300);
    }, duration);
  },

  Storage: {
    get(key, defaultValue = null) {
      try {
        const value = localStorage.getItem(key);
        return value ? JSON.parse(value) : defaultValue;
      } catch (e) {
        console.error('Storage get error:', e);
        return defaultValue;
      }
    },

    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        console.error('Storage set error:', e);
        return false;
      }
    },

    remove(key) {
      try {
        localStorage.removeItem(key);
        return true;
      } catch (e) {
        console.error('Storage remove error:', e);
        return false;
      }
    },

    clear() {
      try {
        localStorage.clear();
        return true;
      } catch (e) {
        console.error('Storage clear error:', e);
        return false;
      }
    }
  },

  ChromeStorage: {
    async get(keys, defaultValue = null) {
      return new Promise((resolve) => {
        chrome.storage.local.get(keys, (result) => {
          if (chrome.runtime.lastError) {
            console.error('Chrome storage get error:', chrome.runtime.lastError);
            resolve(defaultValue);
          } else {
            resolve(result[keys] !== undefined ? result[keys] : defaultValue);
          }
        });
      });
    },

    async set(key, value) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ [key]: value }, () => {
          if (chrome.runtime.lastError) {
            console.error('Chrome storage set error:', chrome.runtime.lastError);
            resolve(false);
          } else {
            resolve(true);
          }
        });
      });
    },

    async remove(key) {
      return new Promise((resolve) => {
        chrome.storage.local.remove(key, () => {
          if (chrome.runtime.lastError) {
            console.error('Chrome storage remove error:', chrome.runtime.lastError);
            resolve(false);
          } else {
            resolve(true);
          }
        });
      });
    }
  }
};

window.ScreenshotUtils = ScreenshotUtils;
