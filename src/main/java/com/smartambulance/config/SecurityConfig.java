package com.smartambulance.config;

import com.smartambulance.repository.AppUserRepository;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.*;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.logout.LogoutFilter;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import java.util.Locale;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {
    @Bean PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(12); }
    @Bean UserDetailsService userDetails(AppUserRepository users) {
        return email -> users.findByEmail(email.strip().toLowerCase(Locale.ROOT))
            .map(u->User.withUsername(u.email).password(u.passwordHash).roles(u.role.name()).disabled(!u.enabled).build())
            .orElseThrow(()->new UsernameNotFoundException("Invalid credentials"));
    }
    @Bean SecurityFilterChain security(HttpSecurity http, ObjectProvider<DemoWorkspaces> demoWorkspaces) throws Exception {
        http.csrf(csrf->csrf.csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler()))
            .authorizeHttpRequests(auth->auth
                .requestMatchers("/", "/index.html", "/assets/**", "/favicon.svg", "/api/config", "/api/auth/csrf", "/error").permitAll()
                .requestMatchers(HttpMethod.POST,"/api/auth/register").permitAll()
                .anyRequest().authenticated())
            .formLogin(login->login.loginPage("/").loginProcessingUrl("/api/auth/login").usernameParameter("email")
                .successHandler((req,res,authentication)->{res.setContentType("application/json"); res.getWriter().write("{\"ok\":true}");})
                .failureHandler((req,res,e)->{res.setStatus(401);res.setContentType("application/json");res.getWriter().write("{\"message\":\"Invalid email or password\"}");}).permitAll())
            .logout(logout->logout.logoutUrl("/api/auth/logout").deleteCookies("JSESSIONID")
                .logoutSuccessHandler((req,res,auth)->res.setStatus(204)))
            .exceptionHandling(ex->ex
                .authenticationEntryPoint((req,res,e)->{res.setStatus(401);res.setContentType("application/json");res.getWriter().write("{\"message\":\"Please sign in\"}");})
                .accessDeniedHandler((req,res,e)->{res.setStatus(403);res.setContentType("application/json");res.getWriter().write("{\"message\":\"Access denied or session expired. Refresh and try again.\"}");}))
            .headers(headers->headers.contentSecurityPolicy(csp->csp.policyDirectives(
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")))
            .addFilterBefore(new LoginRateLimitFilter(), LogoutFilter.class);
        demoWorkspaces.ifAvailable(store -> http.addFilterAfter(new DemoWorkspaceFilter(store), LogoutFilter.class));
        return http.build();
    }
}
