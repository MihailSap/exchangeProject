package ru.urfu.exchangeProject.mapper;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import ru.urfu.exchangeProject.dto.lot.LotPhotoDataResponse;
import ru.urfu.exchangeProject.dto.lot.LotResponse;
import ru.urfu.exchangeProject.dto.review.ReviewStatistics;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.lot.LotPhoto;
import ru.urfu.exchangeProject.model.lot.LotStatus;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

@Component
public class LotMapper {

    private final CategoryMapper categoryMapper;
    private final UserMapper userMapper;
    private final WantMapper wantMapper;

    @Autowired
    public LotMapper(
            CategoryMapper categoryMapper,
            UserMapper userMapper,
            WantMapper wantMapper
    ) {
        this.categoryMapper = categoryMapper;
        this.userMapper = userMapper;
        this.wantMapper = wantMapper;
    }

    public LotResponse mapToLotResponse(Lot lot, ReviewStatistics reviewStatistics) {
        return new LotResponse(
                lot.getId(),
                lot.getTitle(),
                lot.getDescription(),
                lot.getType(),
                lot.getDeliveryMethod(),
                lot.getEstimatedCost(),
                lot.getCategory() == null ? null : categoryMapper.mapToCategoryShortResponse(lot.getCategory()),
                lot.getRegion(),
                mapToLotPhotoDataResponses(lot.getLotPhotoDataList()),
                userMapper.mapToUserShortResponse(lot.getUser(), reviewStatistics),
                wantMapper.mapToWantResponses(lot.getWants()),
                lot.getStatus(),
                lot.getPublishedAt(),
                lot.getExpiresAt(),
                (lot.getStatus() == LotStatus.REJECTED || lot.getStatus() == LotStatus.HIDDEN) ? lot.getRejectReason() : null,
                lot.getRevision()
        );
    }

    private List<LotPhotoDataResponse> mapToLotPhotoDataResponses(List<LotPhoto> lotPhotoList) {
        return lotPhotoList.stream()
                .sorted(Comparator.comparing(LotPhoto::getPosition, Comparator.nullsLast(Comparator.naturalOrder())).thenComparing(LotPhoto::getId))
                .map(this::mapToLotPhotoDataResponse)
                .toList();
    }

    private LotPhotoDataResponse mapToLotPhotoDataResponse(LotPhoto lotPhoto){
        return new LotPhotoDataResponse(lotPhoto.getId(), lotPhoto.getName());
    }
}
