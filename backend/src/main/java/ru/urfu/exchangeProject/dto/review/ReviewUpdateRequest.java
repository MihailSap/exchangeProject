package ru.urfu.exchangeProject.dto.review;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

public record ReviewUpdateRequest(
        @Min(1)
        @Max(5)
        Short rating,
        String text
) {
}
