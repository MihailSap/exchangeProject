package ru.urfu.exchangeProject.dto.user;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UserFreezeRequest(
        @NotBlank
        @Size(min = 3, max = 500)
        String reason
) {
}
