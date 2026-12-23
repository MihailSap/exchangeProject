package ru.urfu.exchangeProject.model.lot;

import jakarta.persistence.*;
import ru.urfu.exchangeProject.model.BaseEntity;
import ru.urfu.exchangeProject.model.category.Category;
import ru.urfu.exchangeProject.model.chat.Chat;
import ru.urfu.exchangeProject.model.lot.want.Want;
import ru.urfu.exchangeProject.model.offer.Offer;
import ru.urfu.exchangeProject.model.offer.OfferItem;
import ru.urfu.exchangeProject.model.user.User;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "lots")
public class Lot extends BaseEntity {

    private String title;
    private String description;
    private String region;
    @Enumerated(EnumType.STRING)
    private LotType type;
    @Enumerated(EnumType.STRING)
    private DeliveryMethod deliveryMethod;
    private BigDecimal estimatedCost;
    @org.hibernate.annotations.Formula("(select coalesce(avg(r.rating), -1) from reviews r where r.recipient_id = user_id)")
    private Double ownerRating;
    public Double getOwnerRating() { return ownerRating; }
    @Enumerated(EnumType.STRING)
    private LotStatus status;
    private String rejectReason;
    private Instant publishedAt;
    private Instant expiresAt;
    private Instant archivedAt;
    private Instant archiveReminderAt;
    private String draftKey;
    public String getDraftKey() { return draftKey; }
    public void setDraftKey(String draftKey) { this.draftKey = draftKey; }
    @Version
    private long revision;
    public long getRevision() { return revision; }
    public Instant getArchiveReminderAt() { return archiveReminderAt; }
    public void setArchiveReminderAt(Instant archiveReminderAt) { this.archiveReminderAt = archiveReminderAt; }
    private Instant createdAt;
    private Instant updatedAt;
    private Instant deletedAt;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "category_id")
    private Category category;
    @OneToMany(mappedBy = "lot")
    private List<LotPhoto> lotPhotoList = new ArrayList<>();
    @OneToMany(mappedBy = "lot")
    private List<Want> wants = new ArrayList<>();
    @OneToMany(mappedBy = "lot", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<OfferItem> offers = new ArrayList<>();
    @OneToMany(mappedBy = "lot", fetch = FetchType.LAZY)
    private List<Chat> chats = new ArrayList<>();
    @OneToMany(mappedBy = "targetLot", fetch = FetchType.LAZY)
    private List<Offer> offersAsTarget = new ArrayList<>();

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public String getRegion() {
        return region;
    }

    public void setRegion(String region) {
        this.region = region;
    }

    public LotType getType() {
        return type;
    }

    public void setType(LotType type) {
        this.type = type;
    }

    public DeliveryMethod getDeliveryMethod() {
        return deliveryMethod;
    }

    public void setDeliveryMethod(DeliveryMethod deliveryMethod) {
        this.deliveryMethod = deliveryMethod;
    }

    public BigDecimal getEstimatedCost() {
        return estimatedCost;
    }

    public void setEstimatedCost(BigDecimal estimatedCost) {
        this.estimatedCost = estimatedCost;
    }

    public LotStatus getStatus() {
        return status;
    }

    public void setStatus(LotStatus status) {
        this.status = status;
    }

    public String getRejectReason() {
        return rejectReason;
    }

    public void setRejectReason(String rejectReason) {
        this.rejectReason = rejectReason;
    }

    public Instant getPublishedAt() {
        return publishedAt;
    }

    public void setPublishedAt(Instant publishedAt) {
        this.publishedAt = publishedAt;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }

    public void setExpiresAt(Instant expiresAt) {
        this.expiresAt = expiresAt;
    }

    public Instant getArchivedAt() {
        return archivedAt;
    }

    public void setArchivedAt(Instant archivedAt) {
        this.archivedAt = archivedAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }

    public Instant getDeletedAt() {
        return deletedAt;
    }

    public void setDeletedAt(Instant deletedAt) {
        this.deletedAt = deletedAt;
    }

    public User getUser() {
        return user;
    }

    public void setUser(User user) {
        this.user = user;
    }

    public Category getCategory() {
        return category;
    }

    public void setCategory(Category category) {
        this.category = category;
    }

    public List<LotPhoto> getLotPhotoDataList() {
        return lotPhotoList;
    }

    public void setLotPhotoDataList(List<LotPhoto> lotPhotoList) {
        this.lotPhotoList = lotPhotoList;
    }

    public List<Want> getWants() {
        return wants;
    }

    public void setWants(List<Want> wants) {
        this.wants = wants;
    }

    public List<LotPhoto> getLotPhotoList() {
        return lotPhotoList;
    }

    public void setLotPhotoList(List<LotPhoto> lotPhotoList) {
        this.lotPhotoList = lotPhotoList;
    }

    public List<OfferItem> getOffers() {
        return offers;
    }

    public void setOffers(List<OfferItem> offers) {
        this.offers = offers;
    }

    public List<Chat> getChats() {
        return chats;
    }

    public void setChats(List<Chat> chats) {
        this.chats = chats;
    }

    public List<Offer> getOffersAsTarget() {
        return offersAsTarget;
    }

    public void setOffersAsTarget(List<Offer> offersAsTarget) {
        this.offersAsTarget = offersAsTarget;
    }
}
