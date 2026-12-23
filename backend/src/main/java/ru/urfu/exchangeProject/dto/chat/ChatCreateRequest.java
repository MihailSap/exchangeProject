package ru.urfu.exchangeProject.dto.chat;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotNull;

public record ChatCreateRequest(
        @JsonProperty("lot_id")
        @NotNull
        Long lotId,
        @jakarta.validation.constraints.NotBlank
        @jakarta.validation.constraints.Size(max = 2000)
        String message
) {
}
