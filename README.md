# ✈️ FLYPOOL
### Land Together. Ride Together. Pay Less.

**FLYPOOL** is a flight-based airport ride-sharing platform that connects passengers arriving at the same airport and travelling towards similar destinations. Instead of booking separate expensive taxis, passengers can find compatible travellers, share a cab, and split the fare.

Our mission is to make airport transportation smarter, more affordable, and convenient.

---

## 🚀 Project Overview

Imagine landing at Mumbai Airport and paying ₹1,200 for a cab to Thane. At the same time, several passengers from your flight are travelling in the same direction.

Why should everyone book a separate taxi?

FLYPOOL solves this problem by intelligently matching passengers based on:

- Flight number and arrival time.
- Airport and destination.
- Route similarity.
- Passenger availability.
- Vehicle seating capacity.

Passengers can share a ride, reduce individual travel expenses, and enjoy a more convenient airport transfer.

## 🎯 Problem Statement

Passengers arriving at airports often travel towards the same or nearby destinations but book individual taxis due to the lack of a reliable and convenient flight-based ride-sharing platform.

Traditional carpooling applications face scheduling challenges because users have different departure times.

Airport passengers arriving on the same flight have naturally synchronized arrival times, creating an opportunity for intelligent ride matching.

## 💡 Proposed Solution

FLYPOOL provides a centralized platform that connects compatible airport passengers and helps them organize shared rides.

### How It Works

1. **Enter Flight Details:** Passengers enter their flight number, airport, and arrival date.
2. **Add Destination:** Select the destination using location search.
3. **Find Passengers:** The system identifies passengers with compatible routes and arrival times.
4. **Match & Share:** Passengers join an available shared ride.
5. **Split the Fare:** The application calculates individual contributions.
6. **Enjoy the Journey:** Passengers travel together and save money.

---

## ✨ Key Features

### 👤 Passenger Features
- User registration and login.
- Passenger profile management.
- Flight information entry.
- Airport and destination selection.
- Smart passenger matching.
- Shared ride booking.
- Automatic fare splitting.
- Estimated travel cost and savings.
- Booking history.
- Driver and ride details.
- Ride status tracking.
- Ratings and reviews.
- Emergency contact interface.

### 🚗 Driver Features
- Driver registration and profile.
- Vehicle information management.
- Ride request management.
- Accept or reject ride requests.
- Passenger and destination information.
- Earnings dashboard.
- Trip management.

### 🛡️ Admin Features
- Passenger management.
- Driver verification management.
- Booking management.
- Active and completed ride monitoring.
- Platform revenue analytics.
- Complaint and safety management.

### 🧠 Smart Matching System
The matching engine considers:
- Flight arrival compatibility.
- Destination proximity.
- Route overlap.
- Passenger waiting time.
- Available vehicle seats.

### 💰 Fare Splitting
- Transparent fare calculation.
- Equal fare-sharing option.
- Estimated individual savings.
- Configurable platform commission.

---

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| React | Frontend development |
| TypeScript | Type-safe development |
| Tailwind CSS | Responsive UI styling |
| Supabase | Backend and database |
| PostgreSQL | Database management |
| Google Maps API | Maps and route visualization |
| Gemini API | Optional AI-powered features |
| Vercel | Application deployment |

*The technology list describes the intended stack; integrations may be implemented progressively.*

---

## 🏗️ Application Architecture

```text
                 FLYPOOL PLATFORM
                        |
          +-------------+-------------+
          |             |             |
       Passenger      Driver         Admin
       Dashboard    Dashboard     Dashboard
          |             |             |
          +-------------+-------------+
                        |
                  React Frontend
                        |
                  Backend Services
                        |
          +-------------+-------------+
          |             |             |
       Supabase     Matching       Maps API
       Database      Engine
          |
       PostgreSQL
```

---

## 📂 Project Structure

```text
FLYPOOL/
│
├── public/
│   ├── images/
│   └── logo/
│
├── src/
│   ├── components/
│   ├── pages/
│   ├── layouts/
│   ├── hooks/
│   ├── services/
│   ├── utils/
│   ├── types/
│   ├── assets/
│   ├── App.tsx
│   └── main.tsx
│
├── supabase/
│   └── migrations/
│
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

*The structure may evolve as development progresses.*

---

## ⚙️ Installation & Setup

### 1. Clone the Repository

```bash
git clone https://github.com/YOUR-USERNAME/FLYPOOL.git
```

### 2. Navigate to the Project

```bash
cd FLYPOOL
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment Variables

Create a `.env` file in the project root.

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
VITE_GOOGLE_MAPS_API_KEY=your_google_maps_api_key
```

Only add variables for integrations actually used by your implementation. Never commit secret keys or privileged service-role credentials.

### 5. Start the Development Server

```bash
npm run dev
```

Open the local development URL displayed in your terminal.

---

## 📍 Initial Target Market

**Launch City: Mumbai, India**

Initial airport: Chhatrapati Shivaji Maharaj International Airport (BOM).

Potential destination clusters:

- Mumbai Airport → Thane
- Mumbai Airport → Mulund
- Mumbai Airport → Powai
- Mumbai Airport → Bandra
- Mumbai Airport → Navi Mumbai
- Mumbai Airport → Andheri

The initial objective is to validate the ride-sharing concept within Mumbai before expanding to other Indian airports.

---

## 💼 Business Model

FLYPOOL follows a commission-based business model.

Potential revenue streams:

1. Commission on completed shared rides.
2. Premium ride-booking services.
3. Corporate airport transportation partnerships.
4. Travel agency and mobility partnerships.

### Value Proposition

| Stakeholder | Benefits |
|---|---|
| Passengers | Reduced transportation costs |
| Drivers | Better vehicle occupancy |
| Platform | Commission-based revenue |
| Environment | Potential reduction in separate vehicle trips |

---

## 🔐 Safety & Security

Passenger safety is a core consideration.

Planned safety measures:

- Passenger identity verification.
- Flight booking verification.
- Driver document verification.
- Verified user profiles.
- Trip sharing.
- Emergency contact functionality.
- Ratings and reviews.
- Secure authentication.
- Role-based access control.

Real-world identity, flight-ticket and driver verification require appropriate third-party integrations.

---

## 🗺️ Future Roadmap

- [x] Project concept and problem identification.
- [x] Initial product planning.
- [ ] Responsive landing page.
- [ ] Passenger authentication.
- [ ] Flight and destination search.
- [ ] Smart passenger matching.
- [ ] Fare calculation and splitting.
- [ ] Driver dashboard.
- [ ] Admin dashboard.
- [ ] Google Maps integration.
- [ ] Real-time ride tracking.
- [ ] Payment gateway integration.
- [ ] Flight verification integration.
- [ ] Pilot launch in Mumbai.
- [ ] Expansion to other Indian airports.

---

## 🌍 Vision

Our vision is to build an airport mobility ecosystem where passengers travelling in the same direction can connect effortlessly, share transportation, and reduce unnecessary travel expenses.

We believe the future of airport transportation is not just about booking a cab — it is about making better use of the journeys people are already taking.

**FLYPOOL — Land Together. Ride Together. Pay Less.**

---

## 🤝 Contributing

Contributions, suggestions, and feedback are welcome.

If you would like to contribute:

1. Fork this repository.
2. Create a new feature branch.
3. Make your changes.
4. Submit a pull request.

---

## 📄 License

This project is currently under development. Licensing details will be added as the project progresses.

---
live link : https://ai.studio/apps/90e97278-44bf-4b3c-85fb-86fd3df01fd7?fullscreenApplet=true

**Made with ❤️ in India | FLYPOOL**
