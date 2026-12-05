FROM maven:3.9.11-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -B dependency:go-offline
COPY src ./src
RUN mvn -B package -DskipTests
FROM eclipse-temurin:21-jre
WORKDIR /app
RUN useradd --system --uid 10001 ambulance
COPY --from=build /app/target/smart-ambulance-0.1.0.jar /app/app.jar
USER ambulance
EXPOSE 8080
ENTRYPOINT ["java","-jar","/app/app.jar"]
