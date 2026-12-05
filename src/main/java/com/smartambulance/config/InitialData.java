package com.smartambulance.config;

import com.smartambulance.controller.Inputs;
import com.smartambulance.model.*;
import com.smartambulance.model.Types.*;
import com.smartambulance.repository.*;
import com.smartambulance.service.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.UUID;

@Component
public class InitialData implements SmartInitializingSingleton {
    private final AppUserRepository users;
    private final HospitalRepository hospitals;
    private final AmbulanceRepository ambulances;
    private final AccountService accounts;
    private final DispatchService dispatch;
    @Value("${app.demo:false}") private boolean demo;
    @Value("${app.bootstrap-admin-email:}") private String adminEmail;
    @Value("${app.bootstrap-admin-password:}") private String adminPassword;
    public InitialData(AppUserRepository users,HospitalRepository hospitals,AmbulanceRepository ambulances,AccountService accounts,DispatchService dispatch) {
        this.users=users;this.hospitals=hospitals;this.ambulances=ambulances;this.accounts=accounts;this.dispatch=dispatch;
    }
    /** Create the first accounts before the web server starts accepting sign-ins. */
    @Override @Transactional public void afterSingletonsInstantiated() {
        if(users.count()>0) return;
        if(!demo) {
            if(adminEmail.isBlank() || adminPassword.length()<12)
                throw new IllegalStateException("On first start set BOOTSTRAP_ADMIN_EMAIL and a BOOTSTRAP_ADMIN_PASSWORD of at least 12 characters, or explicitly use the demo profile.");
            accounts.create("Administrator",adminEmail,adminPassword,Role.ADMIN,null);return;
        }
        Hospital h1=hospital("Kavali Care · Demo","Trunk Road, Kavali (fictional facility)",14.917,79.993,6);
        hospital("Northside Medical · Demo","North Kavali (fictional facility)",14.936,79.986,4);
        hospital("Coastal Health · Demo","East Kavali (fictional facility)",14.900,80.011,2);
        account("Dispatch Admin","admin",Role.ADMIN,null);
        AppUser user=account("Demo User","user",Role.USER,null);
        AppUser driver=account("Arjun · Demo Driver","driver",Role.DRIVER,null);
        AppUser driver2=account("Priya · Demo Driver","driver2",Role.DRIVER,null);
        AppUser driver3=account("Kiran · Demo Driver","driver3",Role.DRIVER,null);
        account("Hospital Desk","hospital",Role.HOSPITAL,h1.id);
        ambulance("AMB-101",driver.id,14.914,79.992,"ADVANCED",Availability.AVAILABLE);
        ambulance("AMB-102",driver2.id,14.930,79.983,"BASIC",Availability.AVAILABLE);
        ambulance("AMB-103",driver3.id,14.900,80.006,"BASIC",Availability.OFFLINE);
        dispatch.create(new Inputs.Request(UUID.randomUUID().toString(),"Sample Patient","9999999999",
            "Demo pickup · Trunk Road, Kavali","Fictional demonstration request. No real patient or emergency.",Urgency.URGENT,14.9128,79.9927),user);
    }
    private AppUser account(String name,String email,Role role,Long h) {return accounts.create(name,email+"@demo.local","DemoPass123!",role,h);}
    private Hospital hospital(String name,String address,double lat,double lon,int beds) {
        Hospital h=new Hospital();h.name=name;h.address=address;h.latitude=lat;h.longitude=lon;h.availableBeds=beds;return hospitals.save(h);
    }
    private void ambulance(String code,Long driver,double lat,double lon,String type,Availability status) {
        Ambulance a=new Ambulance();a.code=code;a.driverId=driver;a.latitude=lat;a.longitude=lon;a.vehicleType=type;
        a.status=status;a.locationUpdatedAt=Instant.now();ambulances.save(a);
    }
}
