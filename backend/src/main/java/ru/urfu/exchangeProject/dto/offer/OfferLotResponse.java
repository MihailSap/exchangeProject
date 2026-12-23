package ru.urfu.exchangeProject.dto.offer;

import java.math.BigDecimal;

public record OfferLotResponse(Long id, String title, String image, BigDecimal cost, String category, String region, ru.urfu.exchangeProject.model.lot.LotStatus status) {
}
