import axios, { isAxiosError } from 'axios';
import { API_BASE_URL } from '@/constants/config';
import {
  AuthResponse,
  CropPredictionInput,
  CropPredictionResult,
  OcrScanResult,
  Stats,
  User,
  FertilizerInput, 
  FertilizerResult, 
  MlOptions, 
  DiseaseResult,
  DiseaseInfoResult,
  FertilizerDetailsResult,
  SchemesNewsResult,
  WeatherResult,
  Expert,
  Consultation,
  ConsultationPollResult,
  ConsultationReceipt,
  ConsultationPaymentOrder,
  ConsultationPaymentResult,
  RazorpayPaymentResponse,
} from '@/types/api';
import { getSessionCookie, setSessionCookie } from './session-store';
import { Platform } from 'react-native';

type UploadFile = { uri: string; name: string; mimeType?: string };

async function appendFile(form: FormData, field: string, file: UploadFile, fallbackType: string) {
  if (Platform.OS === 'web') {
    // Browsers need a real Blob/File, not the React Native { uri } object
    const blob = await (await fetch(file.uri)).blob();
    form.append(field, blob, file.name);
  } else {
    form.append(field, {
      uri: file.uri,
      name: file.name,
      type: file.mimeType || fallbackType,
    } as unknown as Blob);
  }
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: true,
});

export function getApiError(error: unknown, fallback: string) {
  if (isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || error.message || fallback;
  }
  return error instanceof Error ? error.message : fallback;
}

api.interceptors.request.use(async (config) => {
  const token = await getSessionCookie();   // we now store the token here
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export async function login(input: { email: string; password: string }) {
  const { data } = await api.post<AuthResponse & { token?: string }>('/api/login', input);
  if (data.token) await setSessionCookie(data.token);
  return data;
}

export async function register(input: { name: string; email: string; password: string; location?: string; land_size?: string }) {
  const { data } = await api.post<{ success: boolean; error?: string }>('/api/register', input);
  return data;
}

export async function getCurrentUser() {
  const { data } = await api.get<{ authenticated: boolean; email?: string; name?: string }>('/api/user');
  return data.authenticated && data.email ? { email: data.email, name: data.name || '' } : null;
}

export async function getStats() {
  const { data } = await api.get<Stats>('/api/stats');
  return data;
}

export async function getProfile() {
  const { data } = await api.get<User>('/api/profile');
  return data;
}

export async function updateProfile(input: Pick<User, 'name' | 'location' | 'land_size'>) {
  const { data } = await api.put<{ success: boolean; error?: string }>('/api/profile', input);
  return data;
}

export async function logout() {
  const { data } = await api.post<{ success: boolean }>('/api/logout');
  await setSessionCookie('');
  return data;
}

export async function predictCrop(input: CropPredictionInput) {
  const { data } = await api.post<CropPredictionResult>('/api/predict', input);
  return data;
}

export async function scanSoilReport(file: UploadFile) {
  const form = new FormData();
  await appendFile(form, 'file', file, 'application/octet-stream');
  const { data } = await api.post<OcrScanResult>('/api/ocr-scan', form);
  return data;
}

export async function predictDisease(file: UploadFile) {
  const form = new FormData();
  await appendFile(form, 'image', file, 'image/jpeg');
  const { data } = await api.post<DiseaseResult>('/api/predict-disease', form);
  return data;
}

export async function sendChatMessage(message: string) {
  const { data } = await api.post<{ reply: string }>('/api/chat', { message });
  return data.reply;
}

// api.ts — add these exports

export async function getMlOptions() {
  const { data } = await api.get<MlOptions>('/api/ml-options');
  return data;
}

export async function recommendFertilizer(input: FertilizerInput) {
  const { data } = await api.post<FertilizerResult>('/api/recommend-fertilizer', input);
  return data;
}

export async function getDiseaseInfo(rawClass: string, language: string) {
  // Gemini can take longer than the default 15 s timeout on a cold call
  const { data } = await api.post<DiseaseInfoResult>(
    '/api/disease-info',
    { raw_class: rawClass, language },
    { timeout: 40000 },
  );
  return data;
}

export async function getFertilizerDetails(fertilizer: string, language: string) {
  const { data } = await api.post<FertilizerDetailsResult>(
    '/api/fertilizer-details',
    { fertilizer, language },
    { timeout: 45000 },
  );
  return data;
}

export async function getSchemesNews(topic: string, language: string) {
  const { data } = await api.get<SchemesNewsResult>('/api/schemes-news', {
    params: { topic, language },
    timeout: 45000,
  });
  return data;
}

export async function getWeather() {
  const { data } = await api.get<WeatherResult>('/api/weather', { timeout: 20000 });
  return data;
}

export async function getExperts() {
  const { data } = await api.get<{ success: boolean; experts: Expert[] }>('/api/experts');
  return data.experts;
}

export async function requestConsultation(input: { expert_id: number; topic: string; message: string }) {
  const { data } = await api.post<{ success: boolean; consultation: Consultation }>('/api/consultations', input);
  return data.consultation;
}

export async function getMyConsultations() {
  const { data } = await api.get<{ success: boolean; consultations: Consultation[] }>('/api/my-consultations');
  return data.consultations;
}

export async function getExpertConsultations() {
  const { data } = await api.get<{ success: boolean; consultations: Consultation[] }>('/api/expert/consultations');
  return data.consultations;
}

export async function getConsultationPoll(id: string, after: number) {
  const { data } = await api.get<ConsultationPollResult>(`/api/consultations/${id}/poll`, { params: { after } });
  return data;
}

export async function consultationAction(id: string, action: 'accept' | 'decline' | 'start' | 'end' | 'cancel') {
  const { data } = await api.post<{ success: boolean; consultation: Consultation }>(
    `/api/consultations/${id}/action`,
    { action },
  );
  return data.consultation;
}

export async function sendConsultationMessage(id: string, text: string) {
  const { data } = await api.post<{ success: boolean; id: number }>(`/api/consultations/${id}/messages`, { text });
  return data;
}

export async function createConsultationPaymentOrder(id: string) {
  const { data } = await api.post<ConsultationPaymentOrder>(`/api/consultations/${id}/pay/order`, {});
  return data;
}

export async function verifyConsultationPayment(id: string, payment: RazorpayPaymentResponse) {
  const { data } = await api.post<ConsultationPaymentResult>(
    `/api/consultations/${id}/pay/verify`,
    payment,
  );
  return data;
}

export async function getConsultationReceipt(id: string) {
  const { data } = await api.get<{ success: boolean; receipt: ConsultationReceipt }>(
    `/api/consultations/${id}/receipt`,
  );
  return data.receipt;
}

export async function loginExpert(input: { email: string; password: string }) {
  const { data } = await api.post<{ success: boolean; expert: { id: number; name: string; email: string }; error?: string }>(
    '/api/expert/login',
    input,
  );
  return data;
}

export async function getExpertSession() {
  const { data } = await api.get<{
    authenticated: boolean;
    expert?: { id: number; name: string; email: string };
  }>('/api/expert/me');
  return data;
}

export async function logoutExpert() {
  const { data } = await api.post<{ success: boolean }>('/api/expert/logout');
  return data;
}
