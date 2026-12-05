package com.smartambulance.service;

import org.junit.jupiter.api.Test;
import org.springframework.http.*;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class RoutingServiceTest {
    @Test void trafficRouteParsesCoordinatesAndDurationAndUsesCache() {
        RestClient.Builder builder=RestClient.builder().baseUrl("https://api.tomtom.com");
        MockRestServiceServer server=MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(org.hamcrest.Matchers.containsString("traffic=true")))
            .andRespond(withSuccess("""
                {"routes":[{"summary":{"lengthInMeters":2500,"travelTimeInSeconds":301},
                "legs":[{"points":[{"latitude":14.91,"longitude":79.99},{"latitude":14.92,"longitude":80.00}]}]}]}
                """,MediaType.APPLICATION_JSON));
        RoutingService service=new RoutingService(builder.build(),"fixture-key");
        var r=service.route(14.91,79.99,14.92,80);
        assertThat(r.trafficAware()).isTrue();assertThat(r.etaMinutes()).isEqualTo(6);
        assertThat(r.durationSeconds()).isEqualTo(301);
        assertThat(r.distanceKm()).isEqualTo(2.5);assertThat(r.points()).hasSize(2);
        assertThat(service.route(14.91,79.99,14.92,80)).isSameAs(r);server.verify();
    }
    @Test void quotaFailureReturnsLabelledEstimate() {
        RestClient.Builder builder=RestClient.builder().baseUrl("https://api.tomtom.com");
        MockRestServiceServer server=MockRestServiceServer.bindTo(builder).build();
        server.expect(anything()).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));
        var r=new RoutingService(builder.build(),"fixture-key").route(14.91,79.99,14.92,80);
        assertThat(r.source()).isEqualTo("DISTANCE_ESTIMATE");assertThat(r.trafficAware()).isFalse();server.verify();
    }
    @Test void malformedProviderResponseDoesNotPretendToBeTrafficData() {
        RestClient.Builder builder=RestClient.builder().baseUrl("https://api.tomtom.com");
        MockRestServiceServer server=MockRestServiceServer.bindTo(builder).build();
        server.expect(anything()).andRespond(withSuccess("{\"routes\":[]}",MediaType.APPLICATION_JSON));
        var r=new RoutingService(builder.build(),"fixture-key").route(14.91,79.99,14.92,80);
        assertThat(r.trafficAware()).isFalse();assertThat(r.etaMinutes()).isPositive();server.verify();
    }
}
