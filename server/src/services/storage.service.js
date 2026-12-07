const path = require('path');
const fs = require('fs');

const cloudinary = require('cloudinary').v2;
const sharp = require('sharp');
const config = require('../config/env');
const logger = require('../utils/logger');
const AppError = require('../utils/AppError');

// Local uploads directory (used as fallback or for local dev)
const uploadBase = path.resolve(__dirname, '../../uploads');
const folders = ['listings', 'avatars', 'id-photos', 'chat', 'studyloads'];

folders.forEach((folder) => {
  try {
    const dir = path.join(uploadBase, folder);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  } catch (_) {
    // Read-only filesystem in serverless environments (Vercel)
  }
});

// Configure Cloudinary SDK
if (config.cloudinary && config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret) {
  cloudinary.config({
    cloud_name: config.cloudinary.cloudName,
    api_key: config.cloudinary.apiKey,
    api_secret: config.cloudinary.apiSecret,
    secure: true
  });
}

/**
 * Check if Cloudinary is configured and ready
 */
function isCloudinaryConfigured() {
  return Boolean(
    config.cloudinary &&
    config.cloudinary.cloudName &&
    config.cloudinary.apiKey &&
    config.cloudinary.apiSecret
  );
}

/**
 * Determines media type: 'image' or 'video'
 */
function getMediaType(filename = '', mimeType = '') {
  const lowerMime = (mimeType || '').toLowerCase();
  const lowerExt = path.extname(filename || '').toLowerCase();

  if (lowerMime.startsWith('video/') || ['.mp4', '.webm', '.mov', '.m4v', '.avi', '.mkv'].includes(lowerExt)) {
    return 'video';
  }
  return 'image';
}

/**
 * Returns extension from mimeType or filename
 */
function getExtension(filename, mimeType) {
  if (filename) {
    const ext = path.extname(filename).toLowerCase();
    if (ext) return ext;
  }
  if (mimeType) {
    const map = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'video/quicktime': '.mov',
      'video/x-m4v': '.m4v',
      'application/pdf': '.pdf'
    };
    return map[mimeType.toLowerCase()] || (mimeType.startsWith('video/') ? '.mp4' : '.jpg');
  }
  return '.jpg';
}

/**
 * Validates file buffer magic bytes against claimed MIME type.
 * Prevents attackers from uploading malicious files with renamed extensions.
 */
function validateMagicBytes(buffer, mimeType) {
  if (!buffer || buffer.length < 4) return false;

  // Reject anything containing XML/SVG or HTML tags at header
  const headerString = buffer.slice(0, 100).toString('utf8').trim().toLowerCase();
  if (headerString.startsWith('<?xml') || headerString.startsWith('<svg') || headerString.startsWith('<!doctype html') || headerString.startsWith('<html')) {
    return false;
  }

  const signatures = {
    'image/jpeg': [[0xFF, 0xD8, 0xFF]],
    'image/jpg': [[0xFF, 0xD8, 0xFF]],
    'image/png': [[0x89, 0x50, 0x4E, 0x47]],
    'image/gif': [[0x47, 0x49, 0x46, 0x38]],
    'image/webp': null, // RIFF-based, check below
    'video/mp4': null,  // ftyp-based, check below
    'video/quicktime': null,
    'video/webm': [[0x1A, 0x45, 0xDF, 0xA3]],
    'video/x-m4v': null
  };

  const lowerMime = (mimeType || '').toLowerCase();

  // WebP check: RIFF....WEBP
  if (lowerMime === 'image/webp') {
    return buffer.length >= 12 &&
      buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
      buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50;
  }

  // MP4/MOV/M4V check: look for 'ftyp' at offset 4
  if (['video/mp4', 'video/quicktime', 'video/x-m4v'].includes(lowerMime)) {
    if (buffer.length >= 8) {
      const ftyp = buffer.slice(4, 8).toString('ascii');
      return ftyp === 'ftyp';
    }
    return false;
  }

  const sigs = signatures[lowerMime];
  if (!sigs) return false; // Reject unknown MIME signatures for security

  return sigs.some(sig =>
    sig.every((byte, i) => buffer[i] === byte)
  );
}

/**
 * Optimizes image buffer using Sharp:
 * - Strips EXIF metadata to protect user privacy
 * - Resizes high-res images to a max bounding box of 1920x1080 (without enlargement)
 * - Converts to optimized WebP format with quality 80
 * Greatly reduces Cloudinary storage and bandwidth usage.
 */
async function processImage(inputBuffer) {
  try {
    const processed = await sharp(inputBuffer)
      .rotate() // Autorotate based on EXIF before stripping metadata
      .resize(1200, 1200, {
        fit: 'inside',
        withoutEnlargement: true
      })
      .webp({ quality: 75, effort: 4 })
      .toBuffer();

    return {
      buffer: processed,
      mimeType: 'image/webp',
      extension: '.webp'
    };
  } catch (err) {
    logger.warn(`Sharp image processing failed, using original buffer: ${err.message}`);
    return {
      buffer: inputBuffer,
      mimeType: null,
      extension: null
    };
  }
}

/**
 * Constructs a safe public URL for an uploaded file
 */
function buildPublicUrl(key) {
  if (key && (key.startsWith('http://') || key.startsWith('https://'))) {
    return key;
  }
  if (isCloudinaryConfigured()) {
    return cloudinary.url(key, { secure: true });
  }
  return `/uploads/${key}`;
}

/**
 * Save buffer to local filesystem (fallback)
 */
async function saveLocalBuffer(buffer, folder, filename, mediaType = 'image') {
  const targetDir = path.join(uploadBase, folder);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  const filePath = path.join(targetDir, filename);
  await fs.promises.writeFile(filePath, buffer);
  return {
    url: `/uploads/${folder}/${filename}`,
    key: `${folder}/${filename}`,
    filename,
    mediaType,
    size: buffer.length,
    storage: 'local'
  };
}

/**
 * Upload a binary buffer to Cloudinary (or local fallback)
 *
 * @param {Buffer} buffer - File buffer
 * @param {string} originalFilename - Original name of uploaded file
 * @param {string} mimeType - MIME type (e.g. 'image/jpeg', 'video/mp4')
 * @param {string} folder - Target folder ('listings', 'avatars', 'id-photos', 'chat')
 * @returns {Promise<{ url: string, key: string, filename: string, mediaType: string, size: number, storage: string }>}
 */
async function uploadBuffer(buffer, originalFilename = 'file.jpg', mimeType = 'image/jpeg', folder = 'listings') {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new Error('Invalid buffer provided for upload.');
  }

  const safeFolder = folders.includes(folder) ? folder : 'listings';
  const isPrivateVerificationFolder = safeFolder === 'id-photos' || safeFolder === 'studyloads';
  const isStudyloadPdf = safeFolder === 'studyloads' && mimeType === 'application/pdf' && path.extname(originalFilename).toLowerCase() === '.pdf' && buffer.slice(0, 5).toString('ascii') === '%PDF-';
  if (safeFolder === 'studyloads' && !isStudyloadPdf) throw new Error('Studyload verification accepts PDF documents only.');
  let mediaType = isStudyloadPdf ? 'raw' : getMediaType(originalFilename, mimeType);
  if (!isStudyloadPdf && !validateMagicBytes(buffer, mimeType)) {
    throw new Error('File content does not match the declared file type. Upload rejected for security.');
  }

  let finalBuffer = buffer;
  let finalMime = mimeType;
  let ext = getExtension(originalFilename, mimeType);

  // Optimize and sanitize images via Sharp
  if (mediaType === 'image') {
    const optimized = await processImage(buffer);
    finalBuffer = optimized.buffer;
    if (optimized.extension) {
      ext = optimized.extension;
      finalMime = optimized.mimeType;
    }
  }

  const uniqueId = require('crypto').randomUUID();
  const filename = `${uniqueId}${ext}`;

  if (isCloudinaryConfigured()) {
    try {
      const uploadOptions = {
        folder: `tradelink/${safeFolder}`,
        public_id: mediaType === 'raw' ? filename : uniqueId,
        resource_type: mediaType === 'raw' ? 'raw' : (mediaType === 'video' ? 'video' : 'image'),
        ...(isPrivateVerificationFolder ? { type: 'authenticated' } : {}),
        ...(mediaType !== 'raw' && !isPrivateVerificationFolder && process.env.CLOUDINARY_MODERATION === 'true' ? { moderation: 'aws_rek' } : {}),
        ...(mediaType === 'raw' ? {} : { transformation: mediaType === 'video' ? [
          { quality: 'auto:eco', video_codec: 'auto' }
        ] : [
          { quality: 'auto:good', fetch_format: 'auto', width: 1200, crop: 'limit' }
        ] })
      };

      const result = await new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          uploadOptions,
          (error, res) => {
            if (error) return reject(error);
            resolve(res);
          }
        );
        uploadStream.end(finalBuffer);
      });

      return {
        url: result.secure_url,
        key: result.public_id,
        filename,
        mediaType: result.resource_type === 'video' ? 'video' : mediaType,
        size: result.bytes || finalBuffer.length,
        storage: 'cloudinary'
      };
    } catch (err) {
      logger.error(`Cloudinary upload failed for ${safeFolder}: ${err.message}`);
      if (config.isProduction) {
        throw new AppError('Image storage is temporarily unavailable. Please try again later.', 503);
      }
      return saveLocalBuffer(finalBuffer, safeFolder, filename, mediaType);
    }
  }

  // Vercel/serverless filesystems are ephemeral and may be read-only. Never
  // return a local upload URL in production because it will not be durable.
  if (config.isProduction) {
    throw new AppError('Image storage is not configured. Please contact support.', 503);
  }

  return saveLocalBuffer(finalBuffer, safeFolder, filename, mediaType);
}

/**
 * Upload a Base64 string or Data URI to Cloudinary (or local fallback)
 *
 * @param {string} dataUriOrBase64 - Base64 data URI or raw base64 string
 * @param {string} folder - Target subfolder
 * @returns {Promise<string>} Clean URL of the uploaded image or video
 */
async function uploadBase64(dataUriOrBase64, folder = 'listings') {
  if (!dataUriOrBase64 || typeof dataUriOrBase64 !== 'string') {
    return dataUriOrBase64;
  }

  const trimmed = dataUriOrBase64.trim();

  // Prevent memory exhaustion from oversized base64 payloads
  if (trimmed.length > 15 * 1024 * 1024) {
    throw new Error('Base64 payload exceeds maximum allowed size (15MB).');
  }

  // If already an HTTP(S) URL or /uploads/ path, do not re-upload
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/uploads/')) {
    return trimmed;
  }

  const safeFolder = folders.includes(folder) ? folder : 'listings';

  // Parse buffer fallback & perform magic byte verification
  const dataUriMatch = trimmed.match(/^data:([a-zA-Z0-9/+-]+);base64,(.+)$/);
  let buffer;
  let mimeType = 'image/jpeg';

  if (dataUriMatch) {
    mimeType = dataUriMatch[1];
    buffer = Buffer.from(dataUriMatch[2], 'base64');
  } else if (/^[A-Za-z0-9+/=]+$/.test(trimmed) && trimmed.length > 50) {
    buffer = Buffer.from(trimmed, 'base64');
  } else {
    return trimmed;
  }

  // Strictly check magic bytes on decoded Base64 content
  if (!validateMagicBytes(buffer, mimeType)) {
    throw new Error('Base64 file content failed security signature verification.');
  }

  const ext = getExtension(null, mimeType);
  const result = await uploadBuffer(buffer, `upload${ext}`, mimeType, safeFolder);
  return result.url;
}

/**
 * Parse Cloudinary asset metadata (publicId, resourceType, deliveryType, format) from URL or key
 */
function parseCloudinaryAsset(fileUrlOrKey) {
  if (!fileUrlOrKey || typeof fileUrlOrKey !== 'string') return null;
  const trimmed = fileUrlOrKey.trim();

  if (trimmed.startsWith('tradelink/')) {
    const isRaw = trimmed.toLowerCase().endsWith('.pdf') || trimmed.includes('/studyloads/');
    const formatMatch = trimmed.match(/\.([a-zA-Z0-9]+)$/);
    return {
      publicId: isRaw ? trimmed : trimmed.replace(/\.[^/.]+$/, ''),
      resourceType: isRaw ? 'raw' : 'image',
      deliveryType: (trimmed.includes('/id-photos/') || trimmed.includes('/studyloads/')) ? 'authenticated' : 'upload',
      format: formatMatch ? formatMatch[1].toLowerCase() : ''
    };
  }

  const urlMatch = trimmed.match(/\/(image|video|raw)\/(upload|authenticated|private)\/(?:s--[^/]+--\/)?(?:v\d+\/)?(.+?)(?:\?.*)?$/i);
  if (urlMatch) {
    const resourceType = urlMatch[1].toLowerCase();
    const deliveryType = urlMatch[2].toLowerCase();
    const tail = decodeURIComponent(urlMatch[3]);
    const formatMatch = tail.match(/\.([a-zA-Z0-9]+)$/);
    const format = formatMatch ? formatMatch[1].toLowerCase() : '';
    const publicId = resourceType === 'raw' ? tail : tail.replace(/\.[^/.]+$/, '');
    return { publicId, resourceType, deliveryType, format };
  }

  return null;
}

/**
 * Helper to extract Cloudinary public ID from URL or key
 */
function extractCloudinaryPublicId(fileUrlOrKey) {
  const parsed = parseCloudinaryAsset(fileUrlOrKey);
  if (parsed) return parsed.publicId;
  return null;
}

/**
 * Check whether a file URL or storage key points to a PDF document
 */
function isPdfUrl(fileUrlOrKey) {
  if (!fileUrlOrKey || typeof fileUrlOrKey !== 'string') return false;
  const lower = fileUrlOrKey.toLowerCase();
  return (
    lower.includes('.pdf') ||
    lower.startsWith('data:application/pdf') ||
    lower.includes('format=pdf') ||
    lower.includes('/raw/upload/') ||
    lower.includes('/raw/authenticated/') ||
    lower.includes('studyload')
  );
}

/**
 * Securely fetches a verification document (PDF or image) as a Buffer for server-authorized streaming.
 * Uses Cloudinary signed private_download_url for raw/authenticated assets so PDFs never fail with 401 ACL errors.
 */
async function fetchDocumentBuffer(fileUrlOrKey) {
  if (!fileUrlOrKey || typeof fileUrlOrKey !== 'string') {
    throw new AppError('Document reference is missing.', 404);
  }
  const trimmed = fileUrlOrKey.trim();

  // 1. Data URI
  if (trimmed.startsWith('data:')) {
    const match = trimmed.match(/^data:([^;]+);base64,(.+)$/i);
    if (!match) throw new AppError('Invalid embedded document format.', 400);
    return {
      buffer: Buffer.from(match[2], 'base64'),
      mimeType: match[1].toLowerCase(),
      isPdf: match[1].toLowerCase() === 'application/pdf'
    };
  }

  // 2. Local /uploads/ disk storage
  if (trimmed.startsWith('/uploads/')) {
    const rel = trimmed.replace(/^\/uploads\//, '');
    const resolvedPath = path.resolve(uploadBase, rel);
    if (!resolvedPath.startsWith(uploadBase + path.sep) || !fs.existsSync(resolvedPath)) {
      throw new AppError('Requested document could not be found on storage.', 404);
    }
    const buffer = await fs.promises.readFile(resolvedPath);
    const ext = path.extname(resolvedPath).toLowerCase();
    const isPdf = ext === '.pdf' || buffer.slice(0, 5).toString('ascii') === '%PDF-';
    const mimeMap = {
      '.pdf': 'application/pdf',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.gif': 'image/gif'
    };
    return {
      buffer,
      mimeType: isPdf ? 'application/pdf' : (mimeMap[ext] || 'application/octet-stream'),
      isPdf
    };
  }

  // 3. Cloudinary asset (including raw PDFs and authenticated verification uploads)
  if (trimmed.includes('res.cloudinary.com') || trimmed.startsWith('tradelink/')) {
    const parsed = parseCloudinaryAsset(trimmed);
    const isPdf = isPdfUrl(trimmed);

    if (isCloudinaryConfigured() && parsed) {
      const candidateUrls = [];
      try {
        const formatArg = parsed.resourceType === 'raw' ? '' : (parsed.format || 'webp');
        candidateUrls.push(
          cloudinary.utils.private_download_url(parsed.publicId, formatArg, {
            resource_type: parsed.resourceType,
            type: parsed.deliveryType,
            expires_at: Math.floor(Date.now() / 1000) + 300
          })
        );
        // Fallback across delivery types if legacy URL differs
        if (parsed.deliveryType !== 'authenticated') {
          candidateUrls.push(
            cloudinary.utils.private_download_url(parsed.publicId, formatArg, {
              resource_type: parsed.resourceType,
              type: 'authenticated',
              expires_at: Math.floor(Date.now() / 1000) + 300
            })
          );
        }
        if (parsed.deliveryType !== 'upload') {
          candidateUrls.push(
            cloudinary.utils.private_download_url(parsed.publicId, formatArg, {
              resource_type: parsed.resourceType,
              type: 'upload',
              expires_at: Math.floor(Date.now() / 1000) + 300
            })
          );
        }
      } catch (err) {
        logger.warn(`Failed to generate Cloudinary private download URL: ${err.message}`);
      }

      if (trimmed.startsWith('https://')) {
        candidateUrls.push(trimmed);
      }

      for (const candidate of candidateUrls) {
        try {
          const resp = await fetch(candidate);
          if (resp.ok) {
            const arrayBuf = await resp.arrayBuffer();
            const buffer = Buffer.from(arrayBuf);
            const detectedPdf = isPdf || buffer.slice(0, 5).toString('ascii') === '%PDF-';
            const respContentType = resp.headers.get('content-type') || '';
            const mimeType = detectedPdf
              ? 'application/pdf'
              : (respContentType && !respContentType.includes('octet-stream') ? respContentType : 'image/jpeg');
            return { buffer, mimeType, isPdf: detectedPdf };
          }
        } catch (_) {
          // Try next candidate URL
        }
      }
    }

    throw new AppError('Could not retrieve verification document from cloud storage.', 502);
  }

  throw new AppError('Unsupported verification document URL.', 400);
}

/**
 * Delete file from Cloudinary or local disk
 *
 * @param {string} fileUrlOrKey - File URL or storage key
 */
async function deleteFile(fileUrlOrKey) {
  if (!fileUrlOrKey || typeof fileUrlOrKey !== 'string') return;

  if (isCloudinaryConfigured() && (fileUrlOrKey.includes('cloudinary') || fileUrlOrKey.includes('tradelink/'))) {
    try {
      const parsed = parseCloudinaryAsset(fileUrlOrKey);
      if (parsed && parsed.publicId) {
        await cloudinary.uploader.destroy(parsed.publicId, {
          resource_type: parsed.resourceType,
          type: parsed.deliveryType,
          invalidate: true
        });
      }
    } catch (err) {
      logger.warn(`Failed to delete object from Cloudinary (${fileUrlOrKey}): ${err.message}`);
    }
    return;
  }

  // Delete local file if it exists
  const localMatch = fileUrlOrKey.replace(/^\/uploads\//, '');
  const localPath = path.resolve(uploadBase, localMatch);
  if (!localPath.startsWith(uploadBase + path.sep)) return;
  try {
    if (fs.existsSync(localPath)) {
      await fs.promises.unlink(localPath);
    }
  } catch (err) {
    logger.warn(`Failed to delete local file (${localPath}): ${err.message}`);
  }
}

/**
 * Diagnostic test for Cloudinary connection
 */
async function testCloudinaryConnection() {
  if (!isCloudinaryConfigured()) {
    return {
      ok: false,
      storage: 'local',
      connected: false,
      message: 'Cloudinary credentials not configured; local storage active.'
    };
  }
  try {
    const ping = await cloudinary.api.ping();
    const isOk = ping.status === 'ok';
    return {
      ok: isOk,
      storage: isOk ? 'cloudinary' : 'local',
      connected: isOk,
      cloudName: config.cloudinary.cloudName,
      message: isOk ? 'Cloudinary storage connected and active.' : 'Cloudinary ping returned non-ok status.'
    };
  } catch (err) {
    return {
      ok: false,
      storage: 'local',
      connected: false,
      message: `Cloudinary ping failed (${err.message}); local storage fallback active.`
    };
  }
}

module.exports = {
  uploadBuffer,
  uploadBase64,
  deleteFile,
  buildPublicUrl,
  isCloudinaryConfigured,
  getMediaType,
  testCloudinaryConnection,
  validateMagicBytes,
  processImage,
  extractCloudinaryPublicId,
  parseCloudinaryAsset,
  isPdfUrl,
  fetchDocumentBuffer
};
