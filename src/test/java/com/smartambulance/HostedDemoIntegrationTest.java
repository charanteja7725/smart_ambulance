package com.smartambulance;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;

import java.net.*;
import java.net.http.*;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = "app.tomtom-api-key=masked...example...")
@ActiveProfiles("hosted-demo")
class HostedDemoIntegrationTest {
    @LocalServerPort int port;
    @Autowired ObjectMapper json;

    private class Browser {
        final HttpClient client = HttpClient.newBuilder()
            .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build();
        String workspace;

        HttpRequest.Builder request(String path) {
            return HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/" + path));
        }
        JsonNode get(String path) throws Exception {
            var response = client.send(request(path).GET().build(), HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).as(path).isEqualTo(200);
            return json.readTree(response.body());
        }
        HttpResponse<String> post(String path, String type, String body, String invite) throws Exception {
            JsonNode csrf = get("auth/csrf");
            var req = request(path).header(csrf.get("headerName").asText(), csrf.get("token").asText())
                .header("Content-Type", type);
            if (invite != null) req.header("X-Demo-Workspace", invite);
            return client.send(req.POST(HttpRequest.BodyPublishers.ofString(body)).build(),
                HttpResponse.BodyHandlers.ofString());
        }
        void login(String role, String invite) throws Exception {
            var reply = post("auth/login", "application/x-www-form-urlencoded",
                "email=" + role + "%40demo.local&password=DemoPass123%21", invite);
            assertThat(reply.statusCode()).as(reply.body()).isEqualTo(200);
            workspace = reply.headers().firstValue("X-Demo-Workspace").orElseThrow();
            assertThat(get("auth/me").get("role").asText()).isEqualTo(role.toUpperCase(java.util.Locale.ROOT));
        }
    }

    @Test void eachBrowserGetsAWorkingTripAndOnlyInvitedBrowsersSeeItsChanges() throws Exception {
        Browser driver = new Browser();
        assertThat(driver.get("config").get("routingConfigured").asBoolean()).isFalse();
        driver.login("driver", null);
        JsonNode sample = driver.get("dashboard").get("requests").get(0);
        assertThat(sample.get("status").asText()).isEqualTo("ASSIGNED");
        var status = driver.post("requests/" + sample.get("id").asLong() + "/status",
            "application/json", "{\"status\":\"ACCEPTED\"}", null);
        assertThat(status.statusCode()).as(status.body()).isEqualTo(200);

        Browser visitor = new Browser();
        visitor.login("admin", null);
        assertThat(visitor.workspace).isNotEqualTo(driver.workspace);
        assertThat(visitor.get("dashboard").get("requests").get(0).get("status").asText()).isEqualTo("ASSIGNED");

        Browser invited = new Browser();
        invited.login("hospital", driver.workspace);
        assertThat(invited.get("dashboard").get("requests").get(0).get("status").asText()).isEqualTo("ACCEPTED");

        String original = driver.workspace;
        assertThat(driver.post("auth/logout", "application/json", "", null).statusCode()).isEqualTo(204);
        driver.login("user", null);
        assertThat(driver.workspace).isEqualTo(original);
        assertThat(driver.get("dashboard").get("requests").get(0).get("status").asText()).isEqualTo("ACCEPTED");
    }
}
