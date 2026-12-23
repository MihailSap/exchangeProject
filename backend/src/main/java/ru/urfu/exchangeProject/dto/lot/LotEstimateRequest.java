package ru.urfu.exchangeProject.dto.lot;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import ru.urfu.exchangeProject.model.lot.LotType;
import ru.urfu.exchangeProject.validation.Region;

import java.util.List;

public record LotEstimateRequest(
        @NotNull @Positive Long categoryId,
        @Region String region,
        @NotNull LotType type,
        @NotNull @Size(min = 3, max = 120) String title,
        @Size(max = 1000) String description,
        @Positive Long lotId,
        @Size(max = 3) List<@NotNull @Positive Long> photoIds
) {}
