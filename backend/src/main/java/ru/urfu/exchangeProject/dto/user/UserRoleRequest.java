package ru.urfu.exchangeProject.dto.user;

import jakarta.validation.constraints.NotNull;
import ru.urfu.exchangeProject.model.user.Role;

public record UserRoleRequest(@NotNull Role role) {
}
