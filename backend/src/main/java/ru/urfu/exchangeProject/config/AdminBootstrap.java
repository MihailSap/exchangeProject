package ru.urfu.exchangeProject.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import ru.urfu.exchangeProject.service.impl.AdminRoleService;

@Component
public class AdminBootstrap implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(AdminBootstrap.class);
    private final AdminRoleService roles;
    private final String email;
    private final String password;

    public AdminBootstrap(AdminRoleService roles,
                          @Value("${app.bootstrap-admin.email}") String email,
                          @Value("${app.bootstrap-admin.password}") String password) {
        this.roles = roles;
        this.email = email;
        this.password = password;
    }

    @Override
    public void run(ApplicationArguments args) {
        roles.bootstrap(email, password).ifPresent(result -> {
            log.info("Создан начальный администратор: {}", result.email());
            if (result.generatedPassword() != null) {
                log.warn("Временный пароль начального администратора: {}", result.generatedPassword());
            }
        });
    }
}
