import axios, { AxiosInstance } from 'axios';
import { cookies } from 'next/headers';

const API_URL = process.env.API_URL;

if (!API_URL) {
  throw new Error('API_URL environment variable is not defined');
}

export const createServerApi = (cookieStore?: ReturnType<typeof cookies>): AxiosInstance => {
  const headers: Record<string, string> = {};

  if (cookieStore) {
    const cookieHeader = cookieStore.toString();
    if (cookieHeader) {
      headers['cookie'] = cookieHeader;
    }
  }

  const api = axios.create({
    baseURL: API_URL,
    timeout: 15000,
    headers,
  });

  return api;
};
