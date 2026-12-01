package ru.urfu.exchangeProject.model.complaint;

import jakarta.persistence.*;
import ru.urfu.exchangeProject.model.BaseEntity;

@Entity
@Table(name = "complaint_attachments")
public class ComplaintAttachment extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "complaint_id", nullable = false)
    private Complaint complaint;
    private String url;

    public Complaint getComplaint() {
        return complaint;
    }

    public void setComplaint(Complaint complaint) {
        this.complaint = complaint;
    }

    public String getUrl() {
        return url;
    }

    public void setUrl(String url) {
        this.url = url;
    }
}
