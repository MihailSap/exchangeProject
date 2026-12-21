package ru.urfu.exchangeProject.dto.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@Schema(name = "Запрос для регистрации пользователя")
public record RegisterRequest(
        @Schema(example = "user@mail.com")
        @Email
        @Size(max = 255)
        @NotNull
        @NotBlank
        String email,
        @Schema(example = "1234567890")
        @Size(min = 8)
        @NotNull
        String password,
        @Schema(example = "user")
        @NotNull
        String name
) {
}
