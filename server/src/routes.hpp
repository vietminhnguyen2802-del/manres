// Route registration, one function per area (same URLs and JSON as the former Next.js API routes).
#pragma once

namespace hb {

void registerAuthRoutes();     // /api/auth/*, /api/session
void registerMenuRoutes();     // /api/menu, /api/products/{id}, /api/quote, /api/img/{slug}, /api/uploads/{name}
void registerOrderRoutes();    // /api/orders*, /api/service-requests*, /api/events, /api/staff/stats
void registerAdminRoutes();    // /api/admin/*
void registerChatRoutes();     // /api/chat, /api/chat/confirm
void registerBaRoutes();       // /api/admin/ba/* (AI Business Analyst)
void registerStaticRoutes();   // Next.js static export (out/) + /api 404

}  // namespace hb
