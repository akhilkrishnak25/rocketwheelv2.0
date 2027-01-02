import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuid } from 'uuid';

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_DOC_MIME = new Set([
  ...ALLOWED_IMAGE_MIME,
  'application/pdf',
]);

const ALLOWED_SHEET_MIME = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/csv',
  'application/octet-stream',
]);

function makeStorage(subDir: string) {
  const dest = path.resolve(process.cwd(), 'uploads', subDir);
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, dest),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.bin';
      cb(null, `${uuid()}${ext}`);
    },
  });
}

export const uploadImage = multer({
  storage: makeStorage('products'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      return cb(new Error('Only JPEG, PNG, WebP, and GIF images are allowed'));
    }
    cb(null, true);
  },
});

export const uploadVendorDoc = multer({
  storage: makeStorage('vendors'),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_DOC_MIME.has(file.mimetype)) {
      return cb(new Error('Only image or PDF documents are allowed'));
    }
    cb(null, true);
  },
});

const ALLOWED_CATEGORY_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const uploadCategoryImage = multer({
  storage: makeStorage('categories'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_CATEGORY_MIME.has(file.mimetype)) {
      return cb(new Error('Only JPG, JPEG, PNG, and WEBP images are allowed'));
    }
    cb(null, true);
  },
});

export const uploadBanner = multer({
  storage: makeStorage('banners'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      return cb(new Error('Only image files are allowed for banners'));
    }
    cb(null, true);
  },
});

export const uploadDeliveryReceipt = multer({
  storage: makeStorage('delivery'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_DOC_MIME.has(file.mimetype)) {
      return cb(new Error('Only image or PDF receipts are allowed'));
    }
    cb(null, true);
  },
});

export const uploadSpreadsheet = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!['.xlsx', '.xls', '.csv'].includes(ext) && !ALLOWED_SHEET_MIME.has(file.mimetype)) {
      return cb(new Error('Only Excel (.xlsx, .xls) or CSV (.csv) files are allowed'));
    }
    cb(null, true);
  },
});
