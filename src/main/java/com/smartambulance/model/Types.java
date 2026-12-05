package com.smartambulance.model;

public final class Types {
    private Types() {}
    public enum Role { ADMIN, USER, DRIVER, HOSPITAL }
    public enum Availability { AVAILABLE, ASSIGNED, OFFLINE }
    public enum Urgency { ROUTINE, URGENT, CRITICAL }
    public enum Status {
        REQUESTED, ASSIGNED, ACCEPTED, EN_ROUTE, AT_SCENE, TRANSPORTING, COMPLETED, CANCELLED;
        public boolean terminal() { return this == COMPLETED || this == CANCELLED; }
    }
}
