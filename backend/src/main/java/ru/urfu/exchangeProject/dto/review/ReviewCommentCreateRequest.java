package ru.urfu.exchangeProject.dto.review;

import jakarta.validation.constraints.NotNull;

public record ReviewCommentCreateRequest(
        @NotNull
        String text
) {
}
