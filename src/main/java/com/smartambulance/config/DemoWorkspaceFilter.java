package com.smartambulance.config;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.http.ResponseCookie;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.sql.SQLException;

/** Session authentication always stays with the database where the visitor signed in. */
class DemoWorkspaceFilter extends OncePerRequestFilter {
    private static final String ATTRIBUTE = "ambulance.demoWorkspace";
    private static final String HEADER = "X-Demo-Workspace";
    private static final String COOKIE = "AMB_DEMO";
    private final DemoWorkspaces workspaces;

    DemoWorkspaceFilter(DemoWorkspaces workspaces) { this.workspaces = workspaces; }

    @Override protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getServletPath();
        return !path.startsWith("/api/") || path.equals("/api/config") || path.equals("/api/auth/csrf");
    }

    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                               FilterChain chain) throws ServletException, IOException {
        HttpSession session = request.getSession(false);
        String bound = session == null ? null : (String) session.getAttribute(ATTRIBUTE);
        String path = request.getServletPath();
        boolean signingIn = request.getMethod().equals("POST") &&
            (path.equals("/api/auth/login") || path.equals("/api/auth/register"));
        String id = bound;
        String invitation = signingIn ? request.getHeader(HEADER) : null;
        if (id == null && signingIn) id = invitation == null ? rememberedWorkspace(request) : invitation;
        boolean create = signingIn && bound == null && invitation == null;
        String active;
        try {
            active = workspaces.enter(id, create);
        } catch (SQLException e) {
            throw new ServletException("Unable to prepare the presentation data", e);
        }
        if (active == null) {
            boolean expired = id != null && !id.isEmpty();
            if (bound != null) {
                session.invalidate();
                SecurityContextHolder.clearContext();
            }
            response.setStatus(create ? 503 : expired && signingIn ? 410 : 401);
            response.setContentType("application/json");
            response.getWriter().write(create ? "{\"message\":\"All demo workspaces are in use. Try again later.\"}" :
                "{\"message\":\"Sign in to open a fresh demo workspace.\"}");
            return;
        }
        try {
            if (signingIn) {
                request.getSession().setAttribute(ATTRIBUTE, active);
                boolean secure = request.isSecure() || request.getServletContext().getSessionCookieConfig().isSecure();
                response.addHeader("Set-Cookie", ResponseCookie.from(COOKIE, active).path("/api")
                    .httpOnly(true).sameSite("Lax").secure(secure).build().toString());
            }
            if (signingIn || path.equals("/api/auth/me")) {
                response.setHeader(HEADER, active);
                response.setHeader("Cache-Control", "no-store");
            }
            chain.doFilter(request, response);
        } finally {
            workspaces.leave();
        }
    }

    private static String rememberedWorkspace(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            for (Cookie cookie : cookies) if (cookie.getName().equals(COOKIE)) return cookie.getValue();
        }
        return null;
    }
}
