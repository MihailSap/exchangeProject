package ru.urfu.exchangeProject.dto.moderation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record RejectRequest(
        @NotNull
        @NotBlank
        @Size(max = 100_000)
        String reason,
        Long revision
) {
}
