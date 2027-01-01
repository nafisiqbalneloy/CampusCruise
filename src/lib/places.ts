// Places students ask for most, so the usual picks work at once and without a map search.
export type Place = { name: string; area: string; lat: number; lng: number };

const LIST: [string, string, number, number][] = [
  ['UIU Campus', 'United City, Madani Avenue', 23.7975, 90.4497], ['Notun Bazar', 'Pragati Sarani', 23.7976, 90.4236], ['Aftabnagar', 'Main gate side', 23.766, 90.429],
  ['Badda', 'Middle Badda', 23.7806, 90.4267], ['Rampura', 'DIT Road', 23.7612, 90.4208], ['Bashundhara', 'Jamuna Future Park', 23.8135, 90.4242],
  ['Kuril', 'Bishwa Road', 23.8192, 90.4222], ['Gulshan 1', 'Circle', 23.7806, 90.4168], ['Gulshan 2', 'Circle', 23.7947, 90.4143],
  ['Banani', 'Kemal Ataturk Avenue', 23.7937, 90.4043], ['Mohakhali', 'Bus stop', 23.7777, 90.4054], ['Farmgate', 'Kazi Nazrul Islam Avenue', 23.7581, 90.3897],
  ['Dhanmondi 27', 'Mirpur Road', 23.7556, 90.3748], ['Mohammadpur', 'Bus stand', 23.757, 90.3617], ['Mirpur 10', 'Circle', 23.8069, 90.3687],
  ['Airport', 'Dhaka–Mymensingh Road', 23.8517, 90.4083], ['Uttara', 'House Building', 23.874, 90.4006], ['Khilgaon', 'Near the flyover', 23.7509, 90.4236],
  ['Malibagh', 'Mor', 23.7501, 90.413], ['Motijheel', 'Shapla Chattar', 23.7265, 90.4217], ['Shahbag', 'Mor', 23.7383, 90.3958], ['Jatrabari', 'Mor', 23.7104, 90.4349],
];
export const PLACES: Place[] = LIST.map(([name, area, lat, lng]) => ({ name, area, lat, lng }));
