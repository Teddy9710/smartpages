/**
 * SmartPages - Common Utilities
 *
 * This file contains shared utility functions used across the extension.
 * All functions are documented with JSDoc and include error handling.
 */

// ============================================================================
// CONSTANTS
// ============================================================================

/** @constant {number} DEFAULT_API_TIMEOUT - Default API request timeout in milliseconds */
const DEFAULT_API_TIMEOUT = 10000;

/** @constant {number} MAX_FILE_SIZE - Maximum file upload size in bytes (5MB) */
const MAX_FILE_SIZE = 5 * 1024 * 1024;

/** @constant {number} STORAGE_WARNING_THRESHOLD - Warn when storage exceeds this (8MB) */
const STORAGE_WARNING_THRESHOLD = 8 * 1024 * 1024;

/** @constant {string[]} SUPPORTED_FILE_FORMATS - Supported document formats for upload */
const SUPPORTED_FILE_FORMATS = ['.txt', '.md', '.html', '.htm', '.rtf', '.pdf', '.docx'];

/** @constant {number} SCREENSHOT_QUALITY - Default screenshot quality (0-100) */
const SCREENSHOT_QUALITY = 60;

/** @constant {number} DEBOUNCE_DELAY - Default debounce delay in milliseconds */
const DEBOUNCE_DELAY = 500;

/** @constant {number} THROTTLE_DELAY - Default throttle delay in milliseconds */
const THROTTLE_DELAY = 200;

/** @constant {number} DEFAULT_MAX_TOKENS - Default max tokens for LLM responses */
const DEFAULT_MAX_TOKENS = 4000;

/** @constant {number} DEFAULT_MAX_INPUT_TOKENS - Default model input budget */
const DEFAULT_MAX_INPUT_TOKENS = 200000;

/** @constant {number} MAX_MODEL_SCREENSHOTS - Maximum screenshots attached to one model request */
const MAX_MODEL_SCREENSHOTS = 12;

/** @constant {number} MIN_MAX_TOKENS - Minimum configurable output tokens */
const MIN_MAX_TOKENS = 500;

/** @constant {number} MAX_MAX_TOKENS - Maximum configurable output tokens */
const MAX_MAX_TOKENS = 12000;

/** @constant {number} MIN_MAX_INPUT_TOKENS - Minimum configurable input budget */
const MIN_MAX_INPUT_TOKENS = 4000;

/** @constant {number} MAX_MAX_INPUT_TOKENS - Maximum configurable input budget */
const MAX_MAX_INPUT_TOKENS = 1000000;

/** @constant {string} DEFAULT_PROMPT_MODE - Default prompt customization mode */
const DEFAULT_PROMPT_MODE = 'append';

/** @constant {string} DEFAULT_OUTPUT_FORMAT - Default generated document format */
const DEFAULT_OUTPUT_FORMAT = 'markdown';

/** @constant {string} DEFAULT_API_FORMAT - Default model API protocol */
const DEFAULT_API_FORMAT = 'openai';

/** @constant {string} DEFAULT_APP_LANGUAGE - Default extension UI language */
const DEFAULT_APP_LANGUAGE = 'zh-CN';

/** @constant {string} DEFAULT_PROMPT_TEMPLATE - Default document generation prompt template */
const DEFAULT_PROMPT_TEMPLATE = `你是一名产品文档编辑。请根据录制到的网页操作，生成一份清晰、简洁、可直接使用的 Markdown 文档。

任务描述：
{{taskDescription}}

录制上下文：
{{sessionInfo}}

操作步骤原始记录：
{{steps}}

写作要求：
- 输出必须是标准 Markdown，不要输出解释性前言。
- 优先简洁，不要为每一步机械拆分“操作目标 / 具体操作 / 页面反馈 / 判断标准”。
- 每个操作步骤通常写 1-2 句话即可，只有复杂步骤才补充必要说明。
- 按录制顺序覆盖所有关键动作。只把有录制证据的操作或页面反馈写成已发生的事实；未知信息标注“未记录”或“需人工补充”。
- 可单独提出预期结果、回归场景或排查建议，并明确这些内容尚未从录制中得到验证。
- 敏感信息必须脱敏：密码、令牌、验证码只写“输入密码/验证码”，不要写出录制中出现的具体值。
- 只使用步骤记录中明确给出的 [截图N]，将它放在对应操作附近。沿用原编号，缺失或已隐藏的截图不要补写引用。
- 可以合并连续的细碎点击，但应保留原有动作顺序及各自的截图引用。
- 语言使用简体中文，面向非技术人员，表达清楚、可执行，避免空泛套话。

文档类型要求：
{{documentTypeInstructions}}`;

/** @constant {number} DOC_GEN_TIMEOUT - Timeout for document generation (120s) */
const DOC_GEN_TIMEOUT = 120000;

/** @constant {number} API_TEST_TIMEOUT - Timeout for API test calls (15s) */
const API_TEST_TIMEOUT = 15000;

/** @constant {boolean} DEBUG - Debug logging flag */
const DEBUG = false;

function debugLog(...args) {
  // eslint-disable-next-line no-console -- disabled unless a development build enables DEBUG.
  if (DEBUG) console['debug'](...args);
}

// ============================================================================
// ERROR HANDLING
// ============================================================================

/**
 * Custom error class for extension-specific errors
 * @extends Error
 */
class ExtensionError extends Error {
  /**
   * Creates a new ExtensionError
   * @param {string} message - Error message
   * @param {string} [code] - Error code for categorization
   */
  constructor(message, code = 'UNKNOWN_ERROR') {
    super(message);
    this.name = 'ExtensionError';
    this.code = code;
  }
}

/**
 * Safely executes an async function and handles errors
 * @template T
 * @param {Promise<T>} promise - The promise to execute
 * @param {string} [context='Operation'] - Context description for error messages
 * @param {(error: Error) => void} [onError] - Optional error callback
 * @returns {Promise<T|null>} Result or null on error
 */
async function safeExecute(promise, context = 'Operation', onError) {
  try {
    return await promise;
  } catch (error) {
    console.error(`[Scribe:${context}] Error:`, error);
    if (onError) {
      onError(error);
    }
    return null;
  }
}

/**
 * Wraps chrome.storage API in a Promise for cleaner async/await usage
 * @param {string} area - Storage area ('local' or 'sync')
 * @param {string} method - Method name ('get' or 'set')
 * @param {*} data - Data to pass to the method
 * @returns {Promise<*>} Storage operation result
 * @throws {ExtensionError} If chrome.storage is not available
 */
function storagePromise(area, method, data) {
  return new Promise((resolve, reject) => {
    if (!chrome?.storage?.[area]) {
      reject(new ExtensionError('chrome.storage is not available', 'STORAGE_UNAVAILABLE'));
      return;
    }

    chrome.storage[area][method](data, (result) => {
      if (chrome.runtime.lastError) {
        reject(new ExtensionError(chrome.runtime.lastError.message, 'STORAGE_ERROR'));
      } else {
        resolve(result);
      }
    });
  });
}

// ============================================================================
// STRING UTILITIES
// ============================================================================

/**
 * Escapes HTML to prevent XSS attacks
 * @param {string} text - Text to escape
 * @returns {string} Escaped HTML string
 * @example
 * escapeHtml('<script>alert("xss")</script>')
 * // returns: '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
 */
function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Truncates text to a specified maximum length
 * @param {string} text - Text to truncate
 * @param {number} [maxLength=50] - Maximum length
 * @param {string} [suffix='...'] - Suffix to add when truncated
 * @returns {string} Truncated text
 */
function truncateText(text, maxLength = 50, suffix = '...') {
  if (!text || text.length <= maxLength) return text || '';
  return text.substring(0, maxLength - suffix.length) + suffix;
}

/**
 * Masks an API key for display purposes
 * @param {string} apiKey - The API key to mask
 * @param {number} [visibleChars=7] - Number of characters to show at start
 * @param {number} [endChars=4] - Number of characters to show at end
 * @returns {string} Masked API key
 * @example
 * maskApiKey('sk-1234567890abcdef')
 * // returns: 'sk-1234...cdef'
 */
function maskApiKey(apiKey, visibleChars = 7, endChars = 4) {
  if (!apiKey || apiKey.length < 10) return apiKey || '';
  return apiKey.substring(0, visibleChars) + '...' + apiKey.substring(apiKey.length - endChars);
}

/**
 * Generates a unique session ID
 * @returns {string} Unique session identifier
 */
function generateSessionId() {
  return 'session_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
}

/**
 * Generates a unique document ID
 * @returns {string} Unique document identifier
 */
function generateDocumentId() {
  return Date.now().toString(36) + Math.random().toString(36).substring(2);
}

// ============================================================================
// FILE UTILITIES
// ============================================================================

/**
 * Formats a file size in bytes to human-readable format
 * @param {number} bytes - File size in bytes
 * @returns {string} Formatted file size
 * @example
 * formatFileSize(1536)
 * // returns: '1.5 KB'
 */
function formatFileSize(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size <= 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(size) / Math.log(k)), sizes.length - 1);
  return parseFloat((size / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Checks if a file format is supported
 * @param {File} file - File to check
 * @param {string[]} [supportedFormats=SUPPORTED_FILE_FORMATS] - Array of supported extensions
 * @returns {boolean} True if format is supported
 */
function isSupportedFileFormat(file, supportedFormats = SUPPORTED_FILE_FORMATS) {
  if (!file) return false;
  const ext = '.' + file.name.split('.').pop().toLowerCase();
  return supportedFormats.includes(ext);
}

/**
 * Validates file size against maximum limit
 * @param {File} file - File to validate
 * @param {number} [maxSize=MAX_FILE_SIZE] - Maximum allowed size in bytes
 * @returns {boolean} True if file size is valid
 */
function isValidFileSize(file, maxSize = MAX_FILE_SIZE) {
  return file && file.size <= maxSize;
}

// ============================================================================
// DATE/TIME UTILITIES
// ============================================================================

/**
 * Formats a date to locale string (Chinese)
 * @param {Date|string|number} date - Date to format
 * @returns {string} Formatted date string
 */
function formatDate(date) {
  return new Date(date).toLocaleString('zh-CN');
}

/**
 * Gets a relative time string (e.g., "2 hours ago")
 * @param {Date|string|number} date - Date to compare
 * @returns {string} Relative time string
 */
function getRelativeTime(date) {
  const now = Date.now();
  const past = new Date(date).getTime();
  const diffMs = now - past;
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSecs < 60) return '刚刚';
  if (diffMins < 60) return `${diffMins}分钟前`;
  if (diffHours < 24) return `${diffHours}小时前`;
  if (diffDays < 7) return `${diffDays}天前`;
  return formatDate(date);
}

// ============================================================================
// DOM UTILITIES
// ============================================================================

const HTML_URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'poster', 'xlink:href']);
const SAFE_IMAGE_DATA_URL = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i;

function isSafeHtmlUrl(value, options = {}) {
  const normalized = Array.from(String(value || ''))
    .filter(char => char.charCodeAt(0) > 32 && char.charCodeAt(0) !== 127)
    .join('');
  if (!normalized) return true;
  if (options.allowImageData && SAFE_IMAGE_DATA_URL.test(normalized)) return true;

  const scheme = normalized.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
  return !scheme || ['http', 'https', 'mailto', 'tel'].includes(scheme);
}

function sanitizeHtmlElement(element) {
  if (!element?.attributes) return;

  for (const attr of Array.from(element.attributes)) {
    const name = attr.name.toLowerCase();
    if (name.startsWith('on') || name === 'style' || name === 'srcdoc') {
      element.removeAttribute(attr.name);
      continue;
    }

    if (HTML_URL_ATTRIBUTES.has(name)) {
      const allowImageData = name === 'src' && String(element.tagName || '').toLowerCase() === 'img';
      if (!isSafeHtmlUrl(attr.value, { allowImageData })) {
        element.removeAttribute(attr.name);
      }
    }
  }
}

function sanitizeHtmlDocument(doc) {
  if (!doc?.querySelectorAll) return doc;

  const dangerousSelectors = [
    'script', 'iframe', 'object', 'embed', 'form', 'link', 'style',
    'svg', 'math', 'meta', 'base', 'template'
  ];
  doc.querySelectorAll(dangerousSelectors.join(',')).forEach(el => el.remove());
  doc.querySelectorAll('*').forEach(sanitizeHtmlElement);
  return doc;
}

/**
 * Safely sets innerHTML, sanitizing to prevent XSS
 * @param {HTMLElement} element - Target element
 * @param {string} html - HTML content
 * @param {boolean} [allowBasicFormatting=false] - Allow basic formatting tags
 */
function safeSetInnerHTML(element, html, allowBasicFormatting = false) {
  if (!element) return;
  if (!html) {
    element.replaceChildren();
    return;
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  sanitizeHtmlDocument(doc);

  // If basic formatting is not allowed, strip all tags
  if (!allowBasicFormatting) {
    element.textContent = doc.body.textContent;
  } else {
    element.innerHTML = doc.body.innerHTML;
  }
}

/**
 * Creates a DOM element with properties and children
 * @param {string} tag - HTML tag name
 * @param {Object} [properties={}] - Element properties
 * @param {string|HTMLElement|Array<string|HTMLElement>} [children] - Child elements or text
 * @returns {HTMLElement} Created element
 * @example
 * createElement('div', { className: 'test' }, 'Hello')
 * createElement('button', { onclick: () => {} }, ['Text', createElement('span')])
 */
function createElement(tag, properties = {}, children) {
  const element = document.createElement(tag);

  Object.entries(properties).forEach(([key, value]) => {
    if (key === 'className') {
      element.className = value;
    } else if (key === 'dataset') {
      Object.entries(value).forEach(([dataKey, dataValue]) => {
        element.dataset[dataKey] = dataValue;
      });
    } else if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.substring(2).toLowerCase(), value);
    } else if (key in element) {
      element[key] = value;
    } else {
      element.setAttribute(key, value);
    }
  });

  if (children !== undefined) {
    const childrenArray = Array.isArray(children) ? children : [children];
    childrenArray.forEach(child => {
      if (typeof child === 'string') {
        element.appendChild(document.createTextNode(child));
      } else if (child instanceof HTMLElement) {
        element.appendChild(child);
      }
    });
  }

  return element;
}

/**
 * Debounces a function call
 * @param {Function} func - Function to debounce
 * @param {number} [delay=DEBOUNCE_DELAY] - Delay in milliseconds
 * @returns {Function} Debounced function
 */
function debounce(func, delay = DEBOUNCE_DELAY) {
  let timeoutId;
  return function (...args) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => func.apply(this, args), delay);
  };
}

/**
 * Throttles a function call
 * @param {Function} func - Function to throttle
 * @param {number} [delay=THROTTLE_DELAY] - Delay in milliseconds
 * @returns {Function} Throttled function
 */
function throttle(func, delay = THROTTLE_DELAY) {
  let lastCall = 0;
  return function (...args) {
    const now = Date.now();
    if (now - lastCall >= delay) {
      lastCall = now;
      return func.apply(this, args);
    }
  };
}

// ============================================================================
// API UTILITIES
// ============================================================================

/**
 * Makes an API request with timeout and error handling
 * @param {string} url - Request URL
 * @param {Object} options - Fetch options
 * @param {number} [timeout=DEFAULT_API_TIMEOUT] - Request timeout in milliseconds
 * @returns {Promise<Response>} Fetch response
 * @throws {ExtensionError} On network or timeout errors
 */
async function fetchWithTimeout(url, options = {}, timeout = DEFAULT_API_TIMEOUT) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      throw new ExtensionError('请求超时，请检查网络连接', 'REQUEST_TIMEOUT');
    }
    if (error instanceof TypeError && String(error.message || '').includes('Failed to fetch')) {
      throw new ExtensionError('网络请求失败：无法连接到模型 API。请检查 Base URL、网络代理、服务商跨域/CORS 设置，或稍后重试。', 'NETWORK_ERROR');
    }
    throw new ExtensionError(`网络请求失败: ${error.message}`, 'NETWORK_ERROR');
  }
}

/**
 * Validates a URL string
 * @param {string} urlString - URL to validate
 * @param {string[]} [allowedProtocols=['https:', 'http:']] - Allowed protocols
 * @returns {{valid: boolean, error?: string}} Validation result
 */
function validateUrl(urlString, allowedProtocols = ['https:', 'http:']) {
  try {
    const url = new URL(urlString);
    if (!allowedProtocols.includes(url.protocol)) {
      return {
        valid: false,
        error: `URL协议错误，仅支持: ${allowedProtocols.join(', ')}`
      };
    }
    return { valid: true };
  } catch (error) {
    return {
      valid: false,
      error: `URL格式错误: ${error.message}`
    };
  }
}

/**
 * Converts technical/runtime errors into concise, actionable UI copy.
 * Detailed provider errors should stay in the console instead of being shown
 * verbatim because they can be cryptic and may contain request details.
 *
 * @param {Error|Object|string} error - Error or response-like value
 * @param {string} [language='zh-CN'] - UI language
 * @param {string} [fallback=''] - Context-specific fallback message
 * @returns {string} User-facing message
 */
function formatUserFacingError(error, language = DEFAULT_APP_LANGUAGE, fallback = '') {
  const isEn = language === 'en-US';
  const rawMessage = String(error?.message || error || '').trim();
  const normalized = rawMessage.toLowerCase();
  const code = String(error?.code || '').toUpperCase();
  const status = Number(error?.status || normalized.match(/\b(4\d\d|5\d\d)\b/)?.[1] || 0);
  const t = (zh, en) => isEn ? en : zh;

  if (code === 'EXTENSION_CONTEXT_INVALIDATED' || normalized.includes('extension context invalidated')) {
    return t('扩展刚刚更新或重新加载了。请刷新当前网页后再试。', 'The extension was updated or reloaded. Refresh the current page and try again.');
  }
  if (code === 'CONFIG_ERROR' || code === 'API_KEY_MISSING' || normalized.includes('api key is required')) {
    return t('还没有配置 API 密钥。请先打开“设置”完成模型配置。', 'No API key is configured. Open Settings and finish the model setup first.');
  }
  if (code === 'EMPTY_STEPS') {
    return t('没有可用于生成文档的录制步骤。请先录制至少一个操作。', 'There are no recorded steps to generate from. Record at least one action first.');
  }
  if (code === 'EMPTY_RESPONSE') {
    return t('模型没有返回可用内容。请重试；若仍失败，可在设置中更换模型。', 'The model returned no usable content. Try again, or choose another model in Settings if it keeps happening.');
  }
  if (code === 'REQUEST_TIMEOUT' || error?.name === 'AbortError' || normalized.includes('timeout') || normalized.includes('timed out') || normalized.includes('超时')) {
    return t('等待模型响应超时。请检查网络连接，稍后再试。', 'The model took too long to respond. Check your connection and try again shortly.');
  }
  if (code === 'NETWORK_ERROR' || normalized.includes('failed to fetch') || normalized.includes('networkerror') || normalized.includes('cors')) {
    return t('暂时无法连接模型服务。请检查网络和 API 地址，然后重试。', 'Could not reach the model service. Check your connection and API URL, then try again.');
  }
  if (code === 'INSECURE_URL' || normalized.includes('base url is not a valid') || normalized.includes('url格式错误') || normalized.includes('url协议错误')) {
    return t('API 地址格式不正确。请在“设置”中检查地址后重试。', 'The API URL is not valid. Check it in Settings and try again.');
  }
  if (status === 401 || normalized.includes('unauthorized') || normalized.includes('authentication') || normalized.includes('invalid api key') || normalized.includes('incorrect api key')) {
    return t('API 密钥无效或已过期。请在“设置”中更新密钥后重试。', 'The API key is invalid or expired. Update it in Settings and try again.');
  }
  if (status === 403 || normalized.includes('forbidden')) {
    return t('当前 API 密钥没有访问权限。请检查服务商权限或更换密钥。', 'This API key does not have permission. Check the provider permissions or use another key.');
  }
  if (status === 404 || normalized.includes('model_not_found') || normalized.includes('model not found')) {
    return t('找不到当前模型或接口地址。请在“设置”中检查模型名称和 API 地址。', 'The model or endpoint could not be found. Check the model name and API URL in Settings.');
  }
  if (status === 429 || normalized.includes('rate limit') || normalized.includes('too many requests') || normalized.includes('insufficient_quota') || normalized.includes('quota')) {
    return t('模型服务当前请求较多或额度不足。请稍后重试，并检查账户额度。', 'The model service is busy or the account has insufficient quota. Try later and check the account quota.');
  }
  if (status >= 500 && status <= 599) {
    return t('模型服务暂时不可用。请稍后重试。', 'The model service is temporarily unavailable. Try again shortly.');
  }
  if (code === 'MESSAGE_NO_RESPONSE' || code === 'MESSAGE_ERROR') {
    return t('扩展暂时没有响应。请重新打开扩展；若仍失败，请刷新当前网页。', 'The extension is not responding. Reopen it, or refresh the current page if the issue continues.');
  }
  if (code === 'STORAGE_ERROR' || code === 'STORAGE_UNAVAILABLE') {
    return t('内容暂时无法保存。请检查浏览器存储空间后重试。', 'The content could not be saved. Check browser storage space and try again.');
  }

  // Recording errors produced by the background service already contain a
  // concrete recovery action and are safe to keep.
  if (/请|无法在系统页面|普通网页|刷新|录制/.test(rawMessage) && !/api调用失败|network|chrome\.|background|invalid/i.test(rawMessage)) {
    return rawMessage;
  }
  return fallback || t('操作没有完成。请稍后重试。', 'The action could not be completed. Try again shortly.');
}

function isLoopbackUrl(urlString) {
  try {
    const { hostname } = new URL(urlString);
    if (hostname === 'localhost' || hostname === '[::1]') return true;
    const parts = hostname.split('.');
    if (parts.length !== 4) return false;
    const nums = parts.map(Number);
    if (nums.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;
    return nums[0] === 127;
  } catch {
    return false;
  }
}

function normalizeBaseUrl(baseUrl, fallback = 'https://api.openai.com/v1') {
  return String(baseUrl || fallback).trim().replace(/\/+$/, '');
}

function getApiFormat(config = {}) {
  return config.apiFormat === 'anthropic' ? 'anthropic' : DEFAULT_API_FORMAT;
}

function parseModelImageDataUrl(dataUrl) {
  const match = String(dataUrl || '').match(
    /^data:image\/(png|jpe?g|gif|webp);base64,([a-z0-9+/=\s]+)$/i
  );
  if (!match) return null;

  const subtype = match[1].toLowerCase();
  return {
    mediaType: `image/${subtype === 'jpg' ? 'jpeg' : subtype}`,
    data: match[2].replace(/\s+/g, ''),
    dataUrl: `data:image/${subtype === 'jpg' ? 'jpeg' : subtype};base64,${match[2].replace(/\s+/g, '')}`
  };
}

function buildModelUserContent(apiFormat, prompt, images = []) {
  const normalizedImages = (Array.isArray(images) ? images : [])
    .map((image, index) => {
      const parsed = parseModelImageDataUrl(image?.dataUrl);
      if (!parsed) return null;
      return {
        ...parsed,
        label: String(image?.label || `Screenshot ${index + 1}`).trim()
      };
    })
    .filter(Boolean)
    .slice(0, MAX_MODEL_SCREENSHOTS);

  if (!normalizedImages.length) return prompt;

  const content = [{ type: 'text', text: prompt }];
  normalizedImages.forEach((image) => {
    content.push({ type: 'text', text: image.label });
    if (apiFormat === 'anthropic') {
      content.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: image.mediaType,
          data: image.data
        }
      });
      return;
    }

    content.push({
      type: 'image_url',
      image_url: { url: image.dataUrl }
    });
  });
  return content;
}

function buildModelApiRequest(config = {}, prompt, options = {}) {
  const apiFormat = getApiFormat(config);
  const baseUrl = normalizeBaseUrl(config.baseUrl);
  const maxTokens = options.maxTokens || config.maxTokens || DEFAULT_MAX_TOKENS;
  const temperature = options.temperature ?? 0.7;
  const model = config.modelName || (apiFormat === 'anthropic' ? 'claude-sonnet-4-20250514' : 'gpt-4o-mini');
  const apiKey = String(config.apiKey || '').trim();
  const userContent = buildModelUserContent(apiFormat, prompt, options.images);

  if (!apiKey) {
    throw new ExtensionError('API Key is required. Please configure it in settings.', 'API_KEY_MISSING');
  }

  const urlValidation = validateUrl(baseUrl);
  if (!urlValidation.valid) {
    throw new ExtensionError('API Base URL is not a valid URL.', 'INSECURE_URL');
  }
  if (new URL(baseUrl).protocol !== 'https:' && !isLoopbackUrl(baseUrl)) {
    throw new ExtensionError(
      'Non-loopback API endpoints must use HTTPS to prevent network-level interception of API keys.',
      'INSECURE_URL'
    );
  }

  if (apiFormat === 'anthropic') {
    return {
      url: `${baseUrl}/messages`,
      fetchOptions: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature,
          messages: [{ role: 'user', content: userContent }]
        })
      }
    };
  }

  const requestBody = {
    model,
    messages: [{ role: 'user', content: userContent }],
    max_tokens: maxTokens
  };
  // Current Kimi and MiniMax reasoning models either fix the sampling
  // temperature or recommend omitting it. Sending SmartPages' generic 0.7
  // default makes otherwise valid domestic presets fail validation.
  if (!['kimi', 'minimax'].includes(config.activeProviderId)) {
    requestBody.temperature = temperature;
  }

  return {
    url: `${baseUrl}/chat/completions`,
    fetchOptions: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(requestBody)
    }
  };
}

function extractModelResponseText(data, apiFormat = DEFAULT_API_FORMAT) {
  if (apiFormat === 'anthropic') {
    return (data?.content || [])
      .map(block => block?.type === 'text' ? block.text : '')
      .filter(Boolean)
      .join('\n')
      .trim();
  }

  return data?.choices?.[0]?.message?.content?.trim() || '';
}

// ============================================================================
// CHROME EXTENSION UTILITIES
// ============================================================================

/**
 * Sends a message to chrome.runtime with error handling
 * @param {Object} message - Message to send
 * @returns {Promise<*>} Response from runtime
 * @throws {ExtensionError} If message sending fails
 */
async function sendMessage(message) {
  return new Promise((resolve, reject) => {
    if (!chrome?.runtime?.id) {
      reject(new ExtensionError('扩展上下文已失效，请刷新当前页面后重试', 'EXTENSION_CONTEXT_INVALIDATED'));
      return;
    }
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        const msg = chrome.runtime.lastError.message || '';
        const code = msg.includes('Extension context invalidated')
          ? 'EXTENSION_CONTEXT_INVALIDATED'
          : 'MESSAGE_ERROR';
        const friendly = code === 'EXTENSION_CONTEXT_INVALIDATED'
          ? '扩展上下文已失效，请刷新当前页面后重试'
          : msg;
        reject(new ExtensionError(friendly, code));
      } else if (response === undefined) {
        reject(new ExtensionError('No response from extension background service worker.', 'MESSAGE_NO_RESPONSE'));
      } else {
        resolve(response);
      }
    });
  });
}

/**
 * Queries chrome.tabs with error handling
 * @param {Object} queryInfo - Query parameters
 * @returns {Promise<chrome.tabs.Tab[]>} Array of tabs
 * @throws {ExtensionError} If query fails
 */
async function queryTabs(queryInfo) {
  return new Promise((resolve, reject) => {
    chrome.tabs.query(queryInfo, (tabs) => {
      if (chrome.runtime.lastError) {
        reject(new ExtensionError(chrome.runtime.lastError.message, 'TABS_ERROR'));
      } else {
        resolve(tabs);
      }
    });
  });
}

/**
 * Checks if a URL is restricted (chrome://, edge://, etc.)
 * @param {string} url - URL to check
 * @returns {boolean} True if URL is restricted
 */
function isRestrictedUrl(url) {
  if (!url) return false;
  const restrictedPrefixes = [
    'chrome://',
    'chrome-extension://',
    'edge://',
    'about:',
    'moz-extension://',
    'chrome-error://'
  ];
  return restrictedPrefixes.some(prefix => url.startsWith(prefix));
}

// ============================================================================
// NOTIFICATION UTILITIES
// ============================================================================

/**
 * Shows a Chrome notification
 * @param {string} title - Notification title
 * @param {string} message - Notification message
 * @param {string} [type='basic'] - Notification type
 * @param {string} [iconUrl] - Custom icon URL
 */
function showNotification(title, message, type = 'basic', iconUrl) {
  const notificationId = 'scribe-' + Date.now();
  const options = {
    type,
    title,
    message,
    iconUrl: iconUrl || chrome.runtime.getURL('icons/icon48.png')
  };

  chrome.notifications.create(notificationId, options, (createdId) => {
    if (chrome.runtime.lastError) {
      console.error('[Scribe:Notification] Failed to show:', chrome.runtime.lastError);
    }
  });
}

// ============================================================================
// CODE DETECTION UTILITIES
// ============================================================================

/**
 * Detects the programming language/type of code
 * @param {string} code - Code snippet to analyze
 * @returns {string} Detected language/type
 */
function detectCodeType(code) {
  if (!code || typeof code !== 'string') return 'unknown';
  const value = code.trim();
  const has = pattern => pattern.test(value);

  if (has(/^\s*#\s*include\b/m) || has(/^\s*#\s*define\b/m) || has(/\bint\s+main\s*\(/)) return 'c_cpp';
  if (has(/^\s*package\s+[\w.]+\s*;/m) || has(/\bpublic\s+class\s+\w+/) || has(/\bSystem\.out\./)) return 'java';
  if (has(/^\s*(def|class)\s+\w+/m) || has(/^\s*from\s+\w[\w.]*\s+import\s+/m) || has(/^\s*import\s+\w[\w.]*/m)) return 'python';
  if (has(/^\s*interface\s+\w+/m) || has(/^\s*type\s+\w+\s*=/m) || has(/:\s*(string|number|boolean)\b/)) return 'typescript';
  if (has(/\b(function|const|let|var)\b/) || has(/=>/) || has(/\bconsole\.log\s*\(/)) return 'javascript';
  if (has(/<!DOCTYPE html/i) || has(/<html[\s>]/i) || has(/<\/?(div|span|section|main|body)\b/i)) return 'html';
  if (has(/^\s*@(?:media|keyframes)\b/m) || has(/^\s*[.#]?[a-z][\w-]*\s*\{[^}]*\}/im)) return 'css';
  if (has(/\b(SELECT|FROM|WHERE|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b/i)) return 'sql';
  if (has(/<\?php/) || has(/\$\w+/)) return 'php';
  if (has(/^\s*def\s+\w+/m) || has(/^\s*require\s+['"]/m) || has(/\bputs\s+/)) return 'ruby';
  if (has(/^\s*package\s+\w+/m) || has(/\bfunc\s+\w+\s*\(/) || has(/:=/)) return 'go';
  if (has(/\bfn\s+\w+\s*\(/) || has(/\bimpl\s+\w+/) || has(/\bpub\s+fn\b/)) return 'rust';

  return 'unknown';
}

/**
 * Extracts function name from code
 * @param {string} code - Code snippet
 * @returns {string} Extracted function name or 'unknown_function'
 */
function extractFunctionName(code) {
  if (!code) return 'unknown_function';

  // Try various patterns
  const patterns = [
    /function\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/,
    /([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\([^)]*\)\s*{/,
    /def\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/,
    /func\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/
  ];

  for (const pattern of patterns) {
    const match = code.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }

  return 'unknown_function';
}

// ============================================================================
// CONFIG UTILITIES
// ============================================================================

/**
 * Loads AI settings and API secrets from persistent or session storage.
 * @async
 * @returns {Promise<{apiKey: string, baseUrl: string, modelName: string, smartDescription: boolean}>}
 */
async function loadConfig() {
  const result = await storagePromise('local', 'get', [
    'apiKey',
    'providerApiKeys',
    'rememberApiKey',
    'baseUrl',
    'modelName',
    'smartDescription',
    'maxTokens',
    'maxInputTokens',
    'multimodalEnabled',
    'pdfOcrEnabled',
    'promptMode',
    'promptAppend',
    'customPrompt',
    'outputFormat',
    'apiFormat',
    'appLanguage',
    'styleGuide',
    'documentExamples',
    'providerProfiles',
    'activeProviderId'
  ]);
  const sessionSecrets = await storagePromise('session', 'get', [
    'apiKey',
    'providerApiKeys'
  ]).catch(() => ({}));
  const storedProviderProfiles = result.providerProfiles && typeof result.providerProfiles === 'object'
    ? result.providerProfiles
    : {};
  const persistentProviderProfiles = Object.fromEntries(
    Object.entries(storedProviderProfiles).map(([id, profile]) => {
      const safeProfile = { ...(profile || {}) };
      delete safeProfile.apiKey;
      return [id, safeProfile];
    })
  );
  const legacyProviderApiKeys = Object.fromEntries(
    Object.entries(storedProviderProfiles)
      .filter(([, profile]) => typeof profile?.apiKey === 'string' && profile.apiKey)
      .map(([id, profile]) => [id, profile.apiKey])
  );
  const rememberApiKey = result.rememberApiKey !== false;
  const activeProviderId = String(result.activeProviderId || '');
  const persistentProviderApiKeys = rememberApiKey && result.providerApiKeys && typeof result.providerApiKeys === 'object'
    ? result.providerApiKeys
    : {};
  const migratedTopLevelApiKey = rememberApiKey && activeProviderId && result.apiKey
    && !persistentProviderApiKeys[activeProviderId] && !legacyProviderApiKeys[activeProviderId]
    ? { [activeProviderId]: String(result.apiKey) }
    : {};
  const providerApiKeys = {
    ...legacyProviderApiKeys,
    ...persistentProviderApiKeys,
    ...migratedTopLevelApiKey,
    ...(sessionSecrets.providerApiKeys && typeof sessionSecrets.providerApiKeys === 'object'
      ? sessionSecrets.providerApiKeys
      : {})
  };
  const providerProfiles = Object.fromEntries(
    Object.entries(persistentProviderProfiles).map(([id, profile]) => [id, {
      ...profile,
      apiKey: String(providerApiKeys[id] || '')
    }])
  );
  const persistentApiKey = rememberApiKey ? String(result.apiKey || '') : '';
  const sessionApiKey = String(sessionSecrets.apiKey || '');
  const activeFallbackApiKey = sessionApiKey || persistentApiKey;
  if (activeProviderId && activeFallbackApiKey && !providerApiKeys[activeProviderId]) {
    providerApiKeys[activeProviderId] = activeFallbackApiKey;
    if (providerProfiles[activeProviderId]) {
      providerProfiles[activeProviderId].apiKey = activeFallbackApiKey;
    }
  }
  const activeProfile = activeProviderId && providerProfiles[activeProviderId]
    ? providerProfiles[activeProviderId]
    : null;
  const parsedMaxTokens = Number.parseInt(activeProfile?.maxTokens ?? result.maxTokens, 10);
  const maxTokens = Number.isFinite(parsedMaxTokens)
    ? Math.min(Math.max(parsedMaxTokens, MIN_MAX_TOKENS), MAX_MAX_TOKENS)
    : DEFAULT_MAX_TOKENS;
  const parsedMaxInputTokens = Number.parseInt(activeProfile?.maxInputTokens ?? result.maxInputTokens, 10);
  const maxInputTokens = Number.isFinite(parsedMaxInputTokens)
    ? Math.min(Math.max(parsedMaxInputTokens, MIN_MAX_INPUT_TOKENS), MAX_MAX_INPUT_TOKENS)
    : DEFAULT_MAX_INPUT_TOKENS;

  if ((persistentApiKey || Object.keys(legacyProviderApiKeys).length) && chrome?.storage?.session) {
    await storagePromise('session', 'set', {
      apiKey: sessionApiKey || activeProfile?.apiKey || persistentApiKey,
      providerApiKeys
    });
  }
  const shouldNormalizePersistentSecrets = rememberApiKey && activeProviderId
    && providerApiKeys[activeProviderId] && (result.apiKey || Object.keys(legacyProviderApiKeys).length);
  if (Object.keys(legacyProviderApiKeys).length || Object.keys(migratedTopLevelApiKey).length || shouldNormalizePersistentSecrets) {
    await storagePromise('local', 'set', {
      providerProfiles: persistentProviderProfiles,
      ...(rememberApiKey ? { providerApiKeys } : {})
    });
    if (rememberApiKey && activeProviderId && providerApiKeys[activeProviderId] && result.apiKey) {
      // Keep one canonical persistent copy per provider instead of retaining
      // the legacy top-level apiKey alongside providerApiKeys.
      await storagePromise('local', 'remove', ['apiKey']);
    }
  }
  if (!rememberApiKey && (result.apiKey || result.providerApiKeys)) {
    await storagePromise('local', 'remove', ['apiKey', 'providerApiKeys']);
  }

  return {
    apiKey: activeProfile?.apiKey || sessionApiKey || persistentApiKey,
    rememberApiKey,
    baseUrl: activeProfile?.baseUrl || result.baseUrl || 'https://api.openai.com/v1',
    modelName: activeProfile?.modelName || result.modelName || 'gpt-3.5-turbo',
    smartDescription: result.smartDescription !== undefined ? result.smartDescription : true,
    maxTokens,
    maxInputTokens,
    multimodalEnabled: activeProfile
      ? activeProfile.multimodalEnabled === true
      : result.multimodalEnabled === true,
    pdfOcrEnabled: result.pdfOcrEnabled === true,
    promptMode: result.promptMode || DEFAULT_PROMPT_MODE,
    promptAppend: result.promptAppend || '',
    customPrompt: result.customPrompt || DEFAULT_PROMPT_TEMPLATE,
    outputFormat: result.outputFormat || DEFAULT_OUTPUT_FORMAT,
    apiFormat: activeProfile?.apiFormat || result.apiFormat || DEFAULT_API_FORMAT,
    appLanguage: result.appLanguage || DEFAULT_APP_LANGUAGE,
    styleGuide: result.styleGuide || '',
    documentExamples: result.documentExamples || {},
    providerProfiles,
    activeProviderId
  };
}

// ============================================================================
// EXPORTS
// ============================================================================

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    ExtensionError,
    formatUserFacingError,
    debugLog,
    safeExecute,
    storagePromise,
    escapeHtml,
    truncateText,
    maskApiKey,
    generateSessionId,
    generateDocumentId,
    formatFileSize,
    isSupportedFileFormat,
    isValidFileSize,
    formatDate,
    getRelativeTime,
    isSafeHtmlUrl,
    sanitizeHtmlElement,
    sanitizeHtmlDocument,
    safeSetInnerHTML,
    createElement,
    debounce,
    throttle,
    loadConfig,
    fetchWithTimeout,
    validateUrl,
    isLoopbackUrl,
    normalizeBaseUrl,
    getApiFormat,
    parseModelImageDataUrl,
    buildModelUserContent,
    buildModelApiRequest,
    extractModelResponseText,
    sendMessage,
    queryTabs,
    isRestrictedUrl,
    showNotification,
    detectCodeType,
    extractFunctionName,
    // Constants
    DEFAULT_API_TIMEOUT,
    MAX_FILE_SIZE,
    STORAGE_WARNING_THRESHOLD,
    DOC_GEN_TIMEOUT,
    API_TEST_TIMEOUT,
    MIN_MAX_TOKENS,
    MAX_MAX_TOKENS,
    MIN_MAX_INPUT_TOKENS,
    MAX_MAX_INPUT_TOKENS,
    DEFAULT_PROMPT_MODE,
    DEFAULT_OUTPUT_FORMAT,
    DEFAULT_API_FORMAT,
    DEFAULT_APP_LANGUAGE,
    DEFAULT_PROMPT_TEMPLATE,
    SUPPORTED_FILE_FORMATS,
    SCREENSHOT_QUALITY,
    DEBOUNCE_DELAY,
    THROTTLE_DELAY,
    DEFAULT_MAX_TOKENS,
    DEFAULT_MAX_INPUT_TOKENS,
    MAX_MODEL_SCREENSHOTS
  };
}
