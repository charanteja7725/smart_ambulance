package com.smartambulance.config;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.web.filter.OncePerRequestFilter;
import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;

/** Single-instance abuse limit. Shared rate limiting is needed for multiple replicas. */
public class LoginRateLimitFilter extends OncePerRequestFilter {
    private record Window(long start,int count) {}
    private final ConcurrentHashMap<String,Window> windows=new ConcurrentHashMap<>();
    @Override protected void doFilterInternal(HttpServletRequest request,HttpServletResponse response,FilterChain chain)
        throws ServletException,IOException {
        if(request.getMethod().equals("POST") && (request.getRequestURI().equals("/api/auth/login") || request.getRequestURI().equals("/api/auth/register"))) {
            long now=System.currentTimeMillis();
            windows.entrySet().removeIf(e->now-e.getValue().start()>60000);
            if(windows.size()>10000) { response.sendError(429);return; }
            Window w=windows.compute(request.getRemoteAddr(),(key,old)-> old==null?new Window(now,1):new Window(old.start(),old.count()+1));
            if(w.count()>30) {
                response.setStatus(429);response.setHeader("Retry-After","60");response.setContentType("application/json");
                response.getWriter().write("{\"message\":\"Too many attempts. Please wait one minute.\"}");return;
            }
        }
        chain.doFilter(request,response);
    }
}
