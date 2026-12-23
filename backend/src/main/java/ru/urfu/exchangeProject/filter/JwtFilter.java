package ru.urfu.exchangeProject.filter;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;
import ru.urfu.exchangeProject.model.jwt.JwtAuthentication;
import ru.urfu.exchangeProject.service.impl.JwtProvider;
import ru.urfu.exchangeProject.utils.JwtUtils;
import ru.urfu.exchangeProject.repository.UserRepository;
import ru.urfu.exchangeProject.model.user.Role;
import ru.urfu.exchangeProject.model.user.UserStatus;

import java.io.IOException;

@Component
public class JwtFilter extends OncePerRequestFilter {

    private static final String AUTHORIZATION = "Authorization";

    private final JwtProvider jwtProvider;
    private final UserRepository userRepository;

    public JwtFilter(JwtProvider jwtProvider, UserRepository userRepository) {
        this.jwtProvider = jwtProvider;
        this.userRepository = userRepository;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain fc)
            throws IOException, ServletException {
        final String token = getTokenFromRequest(request);
        if (token != null) {
            try {
                if (jwtProvider.validateAccessToken(token)) {
                    final Claims claims = jwtProvider.getAccessClaims(token);
                    JwtAuthentication authentication = JwtUtils.generate(claims);
                    if (StringUtils.hasText(authentication.getEmail()) && authentication.getRole() != null) {
                        userRepository.findByEmail(authentication.getEmail()).ifPresent(user -> {
                            authentication.setRole(user.getStatus() != UserStatus.ACTIVE || !user.isEmailConfirmed() ? Role.USER : user.getRole());
                            authentication.setAuthenticated(true);
                            SecurityContextHolder.getContext().setAuthentication(authentication);
                        });
                    }
                }
            } catch (JwtException | IllegalArgumentException exception) {
                SecurityContextHolder.clearContext();
            }
        }
        fc.doFilter(request, response);
    }

    private String getTokenFromRequest(HttpServletRequest request) {
        final String bearer = request.getHeader(AUTHORIZATION);
        if (StringUtils.hasText(bearer) && bearer.startsWith("Bearer ")) {
            return bearer.substring(7);
        }
        return null;
    }
}
