# RocketWheel — Multi-Vendor Hyperlocal Delivery Platform

RocketWheel is a full-stack, multi-vendor hyperlocal commerce and delivery ecosystem powered by **Node.js + Express + TypeScript + Prisma + PostgreSQL (Neon)**, **Socket.IO**, and **4 responsive web/mobile applications** branded with the official RocketWheel identity.

> **Branding:** The exact uploaded RocketWheel logo (`rocketwheel-logo.jpg`) is preserved unchanged in `backend/public/brand/` and every app's `public/brand/` folder, using primary Royal Blue (`#2525D9`), Bright Pink (`#F00062`), and Accent Orange (`#FFA52B`).

---

## Architecture & Applications

| Service / App | Folder | Dev Port | Role / Purpose |
|---|---|---|---|
| **Backend API + Socket.IO** | `backend/` | `4000` | Centralized REST API, OpenAPI Docs (`/api/docs`), JWT + refresh rotation, OTP, fine-grained RBAC, Socket.IO, Excel bulk import, background retry/escalation schedulers |
| **Admin Web Dashboard** | `apps/admin-web/` | `5173` | Super Admin & Sub-admin console with all 23 modules, Recharts analytics, Leaflet GPS verification, custom Module × Action permission matrix, vendor/location scope restrictions |
| **Customer Mobile App (PWA)** | `apps/customer-app/` | `5174` | Guest browsing, GPS location pin picker, nearby approved shop discovery, product variants, multi-shop cart & checkout, coupons, real-time order modification approval, live rider tracking |
| **Vendor Partner App (PWA)** | `apps/vendor-app/` | `5175` | Dashboard & sales chart, **full-screen incoming order alert with repeating custom RocketWheel chime**, Accept/Reject, **mandatory customer-approved Order Modification workflow**, inventory + variants, shop settings w/ GPS pin |
| **Delivery Partner App (PWA)** | `apps/delivery-app/` | `5176` | Online/offline toggle, incoming delivery offer alert with repeating chime, auto-reassignment on reject, route map & Google Maps navigation, live GPS broadcast, OTP delivery completion, earnings wallet |

> **Note on Flutter Mobile Apps:** Flutter/Dart SDK is not installed in the build environment, so the Customer, Vendor, and Delivery Partner apps are delivered as runnable, mobile-first React/TypeScript PWAs connected to the exact same backend APIs and Socket.IO server. Native Flutter wrappers or Android/iOS builds can point directly to `http://<HOST>:4000/api` and the Socket.IO server without backend changes.

---

## Quick Start

### 1. Environment Variables
Copy `backend/.env.example` to `backend/.env` and configure `DATABASE_URL` / `DIRECT_URL` (already provisioned and seeded on Neon PostgreSQL 17 for this workspace).

### 2. Database Setup & Seed
```bash
npm run db:push
npm run db:seed
```

### 3. Run All 5 Services Concurrently
```bash
npm install   # once at root for concurrently
npm run dev
```

Or run individually:
```bash
npm run dev:backend   # http://localhost:4000  (Docs: /api/docs)
npm run dev:admin     # http://localhost:5173
npm run dev:customer  # http://localhost:5174
npm run dev:vendor    # http://localhost:5175
npm run dev:delivery  # http://localhost:5176
```

---

## Seeded Test Accounts (PostgreSQL)

| Role | Email | Password | Notes |
|---|---|---|---|
| **Super Admin** | `admin@rocketwheel.in` | `Admin@123` | Unrestricted `*:*` access |
| **Sub-Admin** | `ops@rocketwheel.in` | `SubAdmin@123` | Scoped to `Kochi`, custom permissions on Vendors/Verification/Orders/Delivery/Complaints |
| **Vendor 1 (Grocery)** | `freshmart@rocketwheel.in` | `Vendor@123` | Approved, Kochi (has Basmati Rice 250g/500g/1kg/5kg variants, Milk, Tomatoes, Apples) |
| **Vendor 2 (Bakery/Food)** | `spicehub@rocketwheel.in` | `Vendor@123` | Approved, Kochi (Bread, Malabar Chicken Biryani w/ variants) |
| **Customer** | `customer@rocketwheel.in` | `Customer@123` | Saved Ravipuram, Kochi address |
| **Delivery Partner** | `rider@rocketwheel.in` | `Delivery@123` | Approved & Online in Kochi |

Seeded coupons: **`ROCKET20`** (20% off above ₹299, max ₹100) and **`WELCOME50`** (Flat ₹50 off above ₹199).

---

## Key Production Workflows Implemented

1. **Multi-Shop Cart & Suborder Splitting:** One checkout creates 1 parent `Order` + separate `VendorOrder` records per shop with independent Haversine delivery charges, taxes, commission calculations, and atomic stock deduction inside a PostgreSQL transaction.
2. **Instant Vendor Alert & Repeating Sound:** Socket.IO pushes `vendor:incoming_order` with `soundChannel: "rocketwheel_order_alert"`. The Vendor app plays a custom repeating Web Audio chime every 4 seconds until the vendor Accepts or Rejects. A background `node-cron` scheduler retries unacknowledged alerts and escalates timeouts to Admin.
3. **Mandatory Vendor Order Modifications:** Vendors can remove unavailable items, suggest replacements, or change qty/variant. Order status shifts to `AWAITING_CUSTOMER_APPROVAL` and packing (`PREPARING` / `READY_FOR_PICKUP`) is **blocked on the backend** until the customer approves/rejects. Totals, taxes, commissions, and partial refund records are automatically recalculated while preserving original immutable snapshots.
4. **Excel Bulk Product Import:** Download template (`GET /api/products/bulk-import/template`), upload `.xlsx`/`.csv`, inspect live validation preview (duplicate SKUs, missing fields, invalid prices/stock), run idempotent background import job (prevents duplicate re-imports via SHA-256 file hash), track progress, and download `.xlsx` error reports.
5. **Intelligent Delivery Assignment & OTP Completion:** Auto-assigns the nearest online approved partner weighted by active workload. Rejections or timeouts automatically reassign to the next partner. Completion requires verifying the 4-digit customer delivery OTP and atomically credits both vendor and delivery partner ledgers.
6. **Backend-Enforced Sub-Admin RBAC:** Every admin endpoint checks `requirePermission(MODULE, ACTION)` plus vendor-ID and city/state scope restrictions.
