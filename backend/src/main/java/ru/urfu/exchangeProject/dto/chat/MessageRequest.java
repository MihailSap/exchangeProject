package ru.urfu.exchangeProject.dto.chat;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record MessageRequest(
        @Size(max = 2000)
        @NotNull
        String text
) {
}
