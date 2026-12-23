package ru.urfu.exchangeProject.service;

import org.springframework.data.domain.Page;
import ru.urfu.exchangeProject.dto.lot.LotCreateRequest;
import ru.urfu.exchangeProject.dto.lot.LotUpdateRequest;
import ru.urfu.exchangeProject.exception.customEx.news.CategoryNotFound;
import ru.urfu.exchangeProject.exception.customEx.news.LotNotFoundException;
import ru.urfu.exchangeProject.exception.customEx.news.LotPhotoNotFoundException;
import ru.urfu.exchangeProject.exception.customEx.news.WantNotFoundException;
import ru.urfu.exchangeProject.model.lot.*;
import ru.urfu.exchangeProject.model.lot.want.Want;
import ru.urfu.exchangeProject.model.user.User;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

public interface LotService {

    List<Lot> getSimilar(Lot lot);

    Lot getForUpdate(long id) throws LotNotFoundException;

    Lot getById(long id) throws LotNotFoundException;

    Lot saveDraft(Lot draft, ru.urfu.exchangeProject.dto.lot.LotDraftRequest request, User user) throws CategoryNotFound;
    Lot submitDraft(Lot draft);
    Lot hide(Lot lot, String reason);

    Lot create(LotCreateRequest lotCreateRequest, String region, User user) throws CategoryNotFound;

    Lot update(LotUpdateRequest lotUpdateRequest, Lot lot) throws CategoryNotFound;

    Lot republicateLot(Lot lot);

    Lot approve(Lot lot);

    Lot reject(Lot lot, String rejectReason);

    Lot softDelete(Lot lot);

    Page<Lot> searchLots(
            String q,
            Long categoryId,
            String region,
            LotType type,
            boolean delivery,
            boolean pickup,
            Long byUser,
            Boolean isMine,
            User currentUser,
            List<LotStatus> statuses,
            BigDecimal minCost,
            BigDecimal maxCost,
            String sort,
            int page,
            int perPage
    ) throws CategoryNotFound;

    Page<Lot> getModerationLots(int page, int perPage);

    Lot updateToModeration(Lot lot);

    Lot updateToCompleted(Lot lot);

    void deletePhoto(Lot lot, LotPhoto lotPhoto);

    void deleteWant(Lot lot, Want want);

    Map<LotStatus, Long> getStatusCounts(long userId);
}
