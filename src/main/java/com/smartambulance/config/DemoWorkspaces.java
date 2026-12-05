package com.smartambulance.config;

import jakarta.annotation.PreDestroy;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.datasource.AbstractDataSource;
import org.springframework.stereotype.Component;

import java.sql.*;
import java.time.Duration;
import java.util.*;

/** A bounded collection of temporary H2 databases for the public presentation. */
@Component
@Profile("hosted-demo")
public class DemoWorkspaces extends AbstractDataSource {
    private static final long IDLE_NANOS = Duration.ofMinutes(30).toNanos();
    private static final int MAX_WORKSPACES = 32;
    private final Map<String, Workspace> workspaces = new HashMap<>();
    private final ThreadLocal<Workspace> current = new ThreadLocal<>();
    private final Workspace template = new Workspace();
    private List<String> seedStatements;

    public DemoWorkspaces() throws SQLException {}

    private static final class Workspace implements AutoCloseable {
        final String id = UUID.randomUUID().toString();
        final String url = "jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL";
        final Connection keeper;
        long lastUse = System.nanoTime();
        int requests;

        Workspace() throws SQLException {
            // H2 releases the database when the last connection closes.
            keeper = DriverManager.getConnection(url, "sa", "");
        }
        @Override public void close() throws SQLException { keeper.close(); }
    }

    private String currentUrl() {
        Workspace active = current.get();
        // At startup Flyway, Hibernate and InitialData prepare the template.
        return active == null ? template.url : active.url;
    }
    @Override public Connection getConnection() throws SQLException {
        return getConnection("sa", "");
    }
    @Override public Connection getConnection(String username, String password) throws SQLException {
        return DriverManager.getConnection(currentUrl(), username, password);
    }

    private List<String> seed() throws SQLException {
        if (seedStatements == null) {
            List<String> snapshot = new ArrayList<>();
            try (Statement query = template.keeper.createStatement();
                 ResultSet rows = query.executeQuery("SCRIPT NOPASSWORDS NOSETTINGS")) {
                while (rows.next()) snapshot.add(rows.getString(1));
            }
            seedStatements = List.copyOf(snapshot);
        }
        return seedStatements;
    }

    private Workspace createWorkspace() throws SQLException {
        Workspace workspace = new Workspace();
        try (Statement sql = workspace.keeper.createStatement()) {
            for (String statement : seed()) sql.execute(statement);
            sql.executeUpdate("UPDATE ambulance SET location_updated_at = CURRENT_TIMESTAMP");
        } catch (SQLException failure) {
            workspace.close();
            throw failure;
        }
        workspaces.put(workspace.id, workspace);
        return workspace;
    }

    synchronized String enter(String id, boolean mayCreate) throws SQLException {
        long now = System.nanoTime();
        Iterator<Workspace> entries = workspaces.values().iterator();
        while (entries.hasNext()) {
            Workspace workspace = entries.next();
            if (workspace.requests == 0 && now - workspace.lastUse >= IDLE_NANOS) {
                workspace.close();
                entries.remove();
            }
        }
        Workspace active = workspaces.get(id);
        if (active == null && mayCreate && workspaces.size() < MAX_WORKSPACES) active = createWorkspace();
        if (active == null) return null;
        active.requests++;
        current.set(active);
        return active.id;
    }

    synchronized void leave() {
        Workspace active = current.get();
        active.requests--;
        active.lastUse = System.nanoTime();
        current.remove();
    }

    @PreDestroy
    synchronized void shutdown() throws SQLException {
        for (Workspace workspace : workspaces.values()) workspace.close();
        template.close();
    }
}
