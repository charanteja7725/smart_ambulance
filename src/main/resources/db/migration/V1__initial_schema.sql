CREATE TABLE hospital (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(140) NOT NULL,
 address VARCHAR(240) NOT NULL,
 latitude DOUBLE NOT NULL,
 longitude DOUBLE NOT NULL,
 available_beds INT NOT NULL,
 accepting BOOLEAN NOT NULL,
 version BIGINT NOT NULL DEFAULT 0
);
CREATE TABLE app_user (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(100) NOT NULL,
 email VARCHAR(180) NOT NULL UNIQUE,
 password_hash VARCHAR(100) NOT NULL,
 role VARCHAR(20) NOT NULL,
 enabled BOOLEAN NOT NULL,
 hospital_id BIGINT,
 FOREIGN KEY (hospital_id) REFERENCES hospital(id)
);
CREATE TABLE ambulance (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 code VARCHAR(40) NOT NULL UNIQUE,
 vehicle_type VARCHAR(40) NOT NULL,
 driver_id BIGINT NOT NULL UNIQUE,
 latitude DOUBLE NOT NULL,
 longitude DOUBLE NOT NULL,
 status VARCHAR(20) NOT NULL,
 location_updated_at TIMESTAMP(6) NOT NULL,
 version BIGINT NOT NULL DEFAULT 0,
 FOREIGN KEY (driver_id) REFERENCES app_user(id)
);
CREATE TABLE emergency_request (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 client_token VARCHAR(36) NOT NULL,
 requester_id BIGINT NOT NULL,
 patient_name VARCHAR(100) NOT NULL,
 phone VARCHAR(24) NOT NULL,
 address VARCHAR(240) NOT NULL,
 notes VARCHAR(1500) NOT NULL,
 urgency VARCHAR(20) NOT NULL,
 latitude DOUBLE NOT NULL,
 longitude DOUBLE NOT NULL,
 status VARCHAR(24) NOT NULL,
 ambulance_id BIGINT,
 driver_id BIGINT,
 hospital_id BIGINT,
 eta_minutes INT,
 distance_km DOUBLE,
 route_source VARCHAR(80),
 dispatch_reason VARCHAR(400),
 hospital_ready BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMP(6) NOT NULL,
 updated_at TIMESTAMP(6) NOT NULL,
 version BIGINT NOT NULL DEFAULT 0,
 UNIQUE (requester_id, client_token),
 FOREIGN KEY (requester_id) REFERENCES app_user(id),
 FOREIGN KEY (ambulance_id) REFERENCES ambulance(id),
 FOREIGN KEY (driver_id) REFERENCES app_user(id),
 FOREIGN KEY (hospital_id) REFERENCES hospital(id)
);
CREATE INDEX idx_request_created ON emergency_request(created_at);
CREATE INDEX idx_request_status ON emergency_request(status);
CREATE TABLE request_event (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 request_id BIGINT NOT NULL,
 actor VARCHAR(100) NOT NULL,
 message VARCHAR(400) NOT NULL,
 occurred_at TIMESTAMP(6) NOT NULL,
 FOREIGN KEY (request_id) REFERENCES emergency_request(id)
);
CREATE INDEX idx_event_request ON request_event(request_id);
CREATE TABLE dispatch_mutex (id BIGINT PRIMARY KEY);
INSERT INTO dispatch_mutex (id) VALUES (1);
