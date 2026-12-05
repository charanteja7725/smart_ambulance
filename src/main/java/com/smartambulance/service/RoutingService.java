package com.smartambulance.service;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class RoutingService {
    public record Point(double latitude,double longitude) {}
    public record Route(double distanceKm,int durationSeconds,String source,boolean trafficAware,
                        List<Point> points,Instant calculatedAt) {
        @com.fasterxml.jackson.annotation.JsonProperty("etaMinutes")
        public int etaMinutes() {
            return Math.max(1,(int)Math.ceil(durationSeconds/60.0));
        }
    }
    private record Cache(Route route,long expires) {}
    private final RestClient client;
    private final String key;
    @Value("${GOOGLE_ROUTES_API_KEY:${GOOGLE_MAPS_API_KEY:}}") private String googleKey = "";
    private final Map<String,Cache> cache=new ConcurrentHashMap<>();

    @org.springframework.beans.factory.annotation.Autowired
    public RoutingService(RestClient.Builder builder,@Value("${app.tomtom-api-key:}") String key) {
        this(createClient(builder),key);
    }
    RoutingService(RestClient client,String key) {
        this.client=client;
        this.key=key.contains("...") || key.contains("…") ? "" : key.strip();
    }
    public boolean isConfigured() { return !key.isBlank() || !googleKey.isBlank(); }
    private static RestClient createClient(RestClient.Builder builder) {
        SimpleClientHttpRequestFactory factory=new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(2000); factory.setReadTimeout(3000);
        return builder.requestFactory(factory).baseUrl("https://api.tomtom.com").build();
    }
    public static double distance(double lat1,double lon1,double lat2,double lon2) {
        double lat=Math.toRadians(lat2-lat1),lon=Math.toRadians(lon2-lon1);
        double a=Math.pow(Math.sin(lat/2),2)+Math.cos(Math.toRadians(lat1))*Math.cos(Math.toRadians(lat2))*Math.pow(Math.sin(lon/2),2);
        return 6371*2*Math.atan2(Math.sqrt(Math.min(1,a)),Math.sqrt(Math.max(0,1-a)));
    }
    public Route estimate(double lat1,double lon1,double lat2,double lon2) {
        double km=distance(lat1,lon1,lat2,lon2);
        return new Route(Math.round(km*100.0)/100.0,(int)Math.ceil(km*1.3/30*3600),
            "DISTANCE_ESTIMATE",false,List.of(new Point(lat1,lon1),new Point(lat2,lon2)),Instant.now());
    }
    private Route googleRoute(double lat1,double lon1,double lat2,double lon2) {
        var origin=Map.of("location",Map.of("latLng",Map.of("latitude",lat1,"longitude",lon1)));
        var destination=Map.of("location",Map.of("latLng",Map.of("latitude",lat2,"longitude",lon2)));
        JsonNode json=client.post().uri("https://routes.googleapis.com/directions/v2:computeRoutes")
            .header("X-Goog-Api-Key",googleKey)
            .header("X-Goog-FieldMask","routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline")
            .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
            .body(Map.of("origin",origin,"destination",destination,"travelMode","DRIVE","routingPreference","TRAFFIC_AWARE"))
            .retrieve().body(JsonNode.class);
        JsonNode route=json.path("routes").path(0);
        JsonNode length=route.path("distanceMeters"), duration=route.path("duration");
        if(!length.isIntegralNumber() || length.asLong()<0 || !duration.isTextual())
            throw new IllegalStateException("Missing route metrics");
        double seconds=Double.parseDouble(duration.asText().replaceFirst("s$",""));
        if(!Double.isFinite(seconds)||seconds<0||seconds>Integer.MAX_VALUE) throw new IllegalStateException("Invalid duration");
        List<Point> points=decodePolyline(route.path("polyline").path("encodedPolyline").asText());
        if(points.size()<2) throw new IllegalStateException("No road geometry");
        return new Route(length.asDouble()/1000,(int)Math.ceil(seconds),"GOOGLE_TRAFFIC",true,List.copyOf(points),Instant.now());
    }
    static List<Point> decodePolyline(String encoded) {
        List<Point> points=new ArrayList<>();
        int[] index={0}; long lat=0,lon=0;
        while(index[0]<encoded.length()) {
            lat+=decodeDelta(encoded,index);lon+=decodeDelta(encoded,index);
            double a=lat/1e5,b=lon/1e5;
            if(Math.abs(a)>90||Math.abs(b)>180) throw new IllegalArgumentException("Invalid route coordinates");
            points.add(new Point(a,b));
        }
        return points;
    }
    private static long decodeDelta(String encoded,int[] index) {
        long result=0;int shift=0,value;
        do {
            if(index[0]>=encoded.length()||shift>30) throw new IllegalArgumentException("Malformed polyline");
            value=encoded.charAt(index[0]++)-63;
            if(value<0||value>63) throw new IllegalArgumentException("Malformed polyline");
            result|=(long)(value&31)<<shift;shift+=5;
        } while(value>=32);
        return (result&1)!=0?~(result>>1):(result>>1);
    }
    public Route route(double lat1,double lon1,double lat2,double lon2) {
        if(key.isBlank() && googleKey.isBlank()) return estimate(lat1,lon1,lat2,lon2);
        String coordinates=String.format(Locale.ROOT,"%.5f,%.5f:%.5f,%.5f",lat1,lon1,lat2,lon2);
        long now=System.currentTimeMillis();
        Cache hit=cache.get(coordinates);
        if(hit!=null && hit.expires()>now) return hit.route();
        if(!googleKey.isBlank()) {
            try {
                Route result=googleRoute(lat1,lon1,lat2,lon2);
                if(cache.size()>1000) cache.clear();
                cache.put(coordinates,new Cache(result,now+45000));
                return result;
            } catch(Exception ignored) {
                // Provider credentials and patient coordinates must not appear in logs.
            }
        }
        if(key.isBlank()) return estimate(lat1,lon1,lat2,lon2);
        try {
            JsonNode json=client.get().uri(b->b.path("/routing/1/calculateRoute/"+coordinates+"/json")
                .queryParam("key",key).queryParam("traffic",true).queryParam("departAt","now")
                .queryParam("routeType","fastest").queryParam("travelMode","car").build())
                .retrieve().body(JsonNode.class);
            JsonNode route=json.path("routes").path(0), summary=route.path("summary");
            JsonNode time=summary.path("travelTimeInSeconds"), length=summary.path("lengthInMeters");
            if(!time.isIntegralNumber() || !time.canConvertToInt() || time.intValue()<0
                || !length.isNumber() || !Double.isFinite(length.asDouble()) || length.asDouble()<0)
                throw new IllegalStateException("Route has no usable travel time or distance");
            List<Point> points=new ArrayList<>();
            for(JsonNode leg:route.path("legs")) for(JsonNode p:leg.path("points")) {
                JsonNode lat=p.path("latitude"),lon=p.path("longitude");
                if(!lat.isNumber() || !lon.isNumber() || !Double.isFinite(lat.asDouble()) || !Double.isFinite(lon.asDouble())
                    || Math.abs(lat.asDouble())>90 || Math.abs(lon.asDouble())>180)
                    throw new IllegalStateException("Invalid coordinates in route");
                points.add(new Point(lat.asDouble(),lon.asDouble()));
            }
            if(points.size()<2) throw new IllegalStateException("No geometry");
            Route result=new Route(length.asDouble()/1000,time.intValue(),
                "TOMTOM_TRAFFIC",true,List.copyOf(points),Instant.now());
            if(cache.size()>1000) cache.clear();
            cache.put(coordinates,new Cache(result,now+45000));
            return result;
        } catch(Exception ignored) {
            // Never log provider URLs/exceptions: their query string contains a credential.
            Route fallback=estimate(lat1,lon1,lat2,lon2);
            if(cache.size()>1000) cache.clear();
            cache.put(coordinates,new Cache(fallback,now+30000));
            return fallback;
        }
    }
}
