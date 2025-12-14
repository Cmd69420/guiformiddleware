import axios from "axios";
import { config } from "../config/config.js";

export async function geocodeAddress(address) {
  if (!address) return { lat: null, lng: null };

  const apiKey = config.geocoding.apiKey;

  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
    address
  )}&key=${apiKey}`;

  const response = await axios.get(url);

  if (!response.data.results.length) {
    throw new Error("No geocoding match");
  }

  const { lat, lng } = response.data.results[0].geometry.location;
  return { lat, lng };
}
