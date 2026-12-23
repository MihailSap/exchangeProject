package ru.urfu.exchangeProject.service.impl;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.urfu.exchangeProject.dto.exceptions.ErrorCode;
import ru.urfu.exchangeProject.exception.customEx.NotFoundException;
import ru.urfu.exchangeProject.exception.globalEx.ConflictException;
import ru.urfu.exchangeProject.exception.globalEx.ForbiddenException;
import ru.urfu.exchangeProject.model.user.Role;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.model.user.UserStatus;
import ru.urfu.exchangeProject.repository.UserRepository;
import ru.urfu.exchangeProject.service.NotificationsSettingsService;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

@Service
public class AdminRoleService {
    private static final String ROLE_LOCK = "select pg_advisory_xact_lock(190126, 1)";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final UserRepository users;
    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final NotificationsSettingsService settings;
    private final ModerationAuditService audit;
    private final AccountEvents events;

    public AdminRoleService(UserRepository users, JdbcTemplate jdbc, PasswordEncoder passwordEncoder,
                            NotificationsSettingsService settings, ModerationAuditService audit, AccountEvents events) {
        this.users = users;
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.settings = settings;
        this.audit = audit;
        this.events = events;
    }

    public record BootstrapResult(String email, String generatedPassword) {}

    @Transactional
    public Optional<BootstrapResult> bootstrap(String email, String password) {
        jdbc.execute(ROLE_LOCK);
        if (activeAdminCount() > 0) return Optional.empty();

        email = email == null ? "" : email.trim();
        if (email.length() > 100 || !email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")) {
            throw new IllegalStateException("Некорректный APP_BOOTSTRAP_ADMIN_EMAIL");
        }
        if (users.existsByEmail(email)) {
            throw new IllegalStateException("Почта начального администратора уже занята. Укажите другой APP_BOOTSTRAP_ADMIN_EMAIL.");
        }

        boolean generated = password == null || password.isBlank();
        if (generated) {
            byte[] bytes = new byte[24];
            RANDOM.nextBytes(bytes);
            password = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        }
        if (password.length() < 8 || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new IllegalStateException("APP_BOOTSTRAP_ADMIN_PASSWORD должен содержать не менее 8 символов и не более 72 байт UTF-8");
        }

        User user = new User("Администратор", email, passwordEncoder.encode(password), Role.ADMIN);
        user.setStatus(UserStatus.ACTIVE);
        user.setEmailConfirmed(true);
        user.setCreatedAt(Instant.now());
        user.setUpdatedAt(user.getCreatedAt());
        User saved = users.save(user);
        settings.createDefault(saved);
        return Optional.of(new BootstrapResult(email, generated ? password : null));
    }

    @Transactional
    public void changeRole(String moderatorEmail, long targetId, Role role) {
        jdbc.execute(ROLE_LOCK);
        User moderator = users.findByEmail(moderatorEmail)
                .filter(AdminRoleService::activeAdmin)
                .orElseThrow(() -> new ForbiddenException(ErrorCode.ACCESS_DENIED));
        User target = users.findForUpdate(targetId)
                .filter(user -> user.getDeletedAt() == null)
                .orElseThrow(() -> new NotFoundException(ErrorCode.NOT_FOUND_EXCEPTION));

        if (target.getRole() == role) return;
        if (role == Role.ADMIN && (target.getStatus() != UserStatus.ACTIVE || !target.isEmailConfirmed())) {
            throw new ConflictException(ErrorCode.USER_CONFLICT, "Назначить администратором можно только активного пользователя с подтверждённой почтой.");
        }
        if (role == Role.USER && activeAdmin(target) && activeAdminCount() <= 1) {
            throw new ConflictException(ErrorCode.USER_CONFLICT, "Нельзя снять права у последнего действующего администратора.");
        }

        jdbc.update("update users set role = ?, updated_at = current_timestamp where id = ?",
                String.valueOf(role.ordinal()), targetId);
        audit.record(moderator, role == Role.ADMIN ? "Назначение администратора" : "Снятие прав администратора",
                targetId, target.getName(), "/users/" + targetId, null);
        events.publish(targetId);
    }

    private long activeAdminCount() {
        Long count = jdbc.queryForObject("select count(*) from users where role = ? and status = 'ACTIVE' and email_confirmed = true and deleted_at is null",
                Long.class, String.valueOf(Role.ADMIN.ordinal()));
        return count == null ? 0 : count;
    }

    private static boolean activeAdmin(User user) {
        return user.getRole() == Role.ADMIN && user.getStatus() == UserStatus.ACTIVE
                && user.isEmailConfirmed() && user.getDeletedAt() == null;
    }
}
