export type User = {
  id?: number;
  email: string;
  name: string;
  location?: string;
  land_size?: string;
};

export type AuthResponse = {
  success: boolean;
  user?: User;
  error?: string;
};

export type Stats = {
  total: number;
  crop: number;
  disease: number;
  fertilizer: number;
};

export type CropPredictionInput = {
  N: number;
  P: number;
  K: number;
  temperature: number;
  humidity: number;
  ph: number;
  rainfall: number;
};

export type CropPredictionResult = {
  success: boolean;
  results: Array<{ crop: string; probability: number }>;
  error?: string;
};

export type SoilExtraction = Partial<Record<'nitrogen' | 'phosphorus' | 'potassium' | 'temperature' | 'humidity' | 'ph' | 'rainfall', number>>;

export type OcrScanResult = {
  success: boolean;
  extracted: SoilExtraction;
  raw_text: string;
  error?: string;
};

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
};

export type FertilizerInput = {
  temperature: number;
  moisture: number;
  rainfall: number;
  ph: number;
  nitrogen: number;
  phosphorous: number;
  potassium: number;
  carbon: number;
  soil_type: string;
  crop_type: string;
};

export type FertilizerResult = {
  success: boolean;
  recommended_fertilizer: string;
  quantity: string;
  confidence: number;
  error?: string;
};

export type MlOptions = {
  soil_types: string[];
  crop_types: string[];
};

export type DiseaseResult = {
  success: boolean;
  plant: string;
  disease: string;
  confidence: number;
  raw_class: string;
  severity: string | null;
  treatment: string[];
  prevention: string | null;
  error?: string;
};

export type DiseaseInfo = {
  disease_name: string;
  summary: string;
  severity: 'none' | 'low' | 'medium' | 'high';
  severity_label: string;
  symptoms: string[];
  causes: string[];
  treatment: string[];
  prevention: string[];
  when_to_consult: string;
};

export type DiseaseInfoResult = {
  success: boolean;
  language: string;
  info?: DiseaseInfo;
  error?: string;
};

export type FertilizerDetails = {
  overview: string;
  composition: string;
  nutrients_supplied: string;
  how_to_apply: string[];
  best_time: string;
  benefits: string[];
  precautions: string[];
  suitable_crops: string[];
  alternatives: string[];
  storage: string;
};

export type FertilizerDetailsResult = {
  success: boolean;
  language: string;
  source?: 'gemini' | 'offline';
  details?: FertilizerDetails;
  error?: string;
};

export type SchemesNewsItem = {
  title: string;
  tag: string;
  link: string;
  source: string;
  date: string;
};

export type SchemesNewsResult = {
  success: boolean;
  topic: string;
  language: string;
  translated: boolean;
  items: SchemesNewsItem[];
  overview: string;
  error?: string;
};

export type WeatherForecast = {
  day: string;
  icon: string;
  condition: string;
  high: number;
  low: number;
};

export type WeatherResult = {
  success: boolean;
  reason?: string;
  place?: string;
  icon?: string;
  condition?: string;
  temperature?: number;
  feels_like?: number;
  humidity?: number;
  wind_kmh?: number;
  rain_chance?: number;
  high?: number;
  low?: number;
  forecast?: WeatherForecast[];
  stale?: boolean;
  fetched_at?: string;
};

export type Expert = {
  id: number;
  name: string;
  qualification: string;
  expertise: string[];
  bio: string;
  experience_years: number;
  location: string;
  languages: string[];
  rate_per_minute: number;
  available: boolean;
  is_demo?: boolean;
};

export type ConsultationPayment = {
  paid: boolean;
  receipt_no: string | null;
  method: string | null;
  amount: number;
  paid_at: string | null;
};

export type ConsultationPaymentOrder = {
  key_id: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: { name: string };
};

export type RazorpayPaymentResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

export type ConsultationPaymentResult = {
  success: boolean;
  payment: ConsultationPayment;
  consultation: Consultation;
};

export type Consultation = {
  id: number;
  role: 'farmer' | 'expert';
  topic: string;
  message: string;
  status: 'requested' | 'accepted' | 'active' | 'completed' | 'declined' | 'cancelled';
  rate_per_minute: number;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  ended_by: string | null;
  minutes_billed: number | null;
  amount: number | null;
  elapsed_seconds: number | null;
  expert_name: string;
  expert_qualification: string;
  farmer_name: string;
  idle_limit_minutes: number;
  payment: ConsultationPayment | null;
};

export type ConsultationMessage = {
  id: number;
  sender: 'farmer' | 'expert';
  text: string;
  created_at: string;
};

export type ConsultationPollResult = {
  success: boolean;
  consultation: Consultation;
  messages: ConsultationMessage[];
};

export type ConsultationReceipt = {
  receipt_no: string;
  reference: string;
  method: string;
  amount: number;
  status: string;
  paid_at: string;
  topic: string;
  minutes_billed: number;
  rate_per_minute: number;
  started_at: string;
  ended_at: string;
  expert_name: string;
  expert_qualification: string;
  farmer_name: string;
  role: 'farmer' | 'expert';
};
