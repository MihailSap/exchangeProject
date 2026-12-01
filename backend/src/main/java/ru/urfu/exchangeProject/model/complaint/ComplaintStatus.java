package ru.urfu.exchangeProject.model.complaint;

public enum ComplaintStatus {
    PENDING,
    //TODO: Уточнить
    // Точно ли нужен такой статус? В чем его отличие от PENDING?
    IN_PROGRESS,
    REJECTED,
    ACCEPTED,
    //TODO: Уточнить
    // Точно ли нужен такой статус?
    // Ведь сервер не позволяет создавать дубликаты
    DUPLICATE
}
