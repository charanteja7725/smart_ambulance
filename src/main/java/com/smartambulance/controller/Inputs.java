package com.smartambulance.controller;

import com.smartambulance.model.Types.*;
import jakarta.validation.constraints.*;

public final class Inputs {
    private Inputs() {}
    public record Registration(@NotBlank @Size(max=100) String name,
        @NotBlank @Email @Size(max=180) String email, @NotBlank @Size(min=10,max=64) String password) {}
    public record Account(@NotBlank @Size(max=100) String name,
        @NotBlank @Email @Size(max=180) String email, @NotBlank @Size(min=10,max=64) String password,
        @NotNull Role role, Long hospitalId) {}
    public record Request(@NotBlank @Pattern(regexp="[a-fA-F0-9-]{36}") String clientToken,
        @NotBlank @Size(max=100) String patientName,
        @NotBlank @Pattern(regexp="[+0-9 ()-]{7,24}") String phone,
        @NotBlank @Size(max=240) String address,
        @NotNull @Size(max=1500) String notes, @NotNull Urgency urgency,
        @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude) {}
    public record StatusChange(@NotNull Status status) {}
    public record Location(@NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude) {}
    public record AvailabilityChange(@NotNull Availability status) {}
    public record HospitalInput(@NotBlank @Size(max=140) String name,
        @NotBlank @Size(max=240) String address,
        @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
        @Min(0) @Max(10000) int availableBeds, boolean accepting) {}
    public record Capacity(@Min(0) @Max(10000) int availableBeds, boolean accepting) {}
    public record AmbulanceInput(@NotBlank @Size(max=40) String code,
        @NotBlank @Pattern(regexp="BASIC|ADVANCED") String vehicleType, @NotNull Long driverId,
        @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude) {}
    public record Enabled(boolean enabled) {}
}
