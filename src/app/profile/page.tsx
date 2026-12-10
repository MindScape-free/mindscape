'use client';

import React, { Suspense, useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import ProfileLoading from './loading';
import { motion } from 'framer-motion';
import { useRouter, useSearchParams } from 'next/navigation';
import { mapMindMapRows, mapUserProfileRow } from '@/lib/map-mappers';
import { CANVAS_VIEW_OPTIONS, MAP_DEPTH_OPTIONS, normalizeCanvasView, normalizeMapDepth, normalizeMapPersona, readMapPreferences, saveAccountProfilePreference } from '@/lib/map-preferences';
import { CanvasActionIcon } from '@/components/mind-map/canvas-action-icons';
import { useAuth } from '@/lib/auth-context';
import { getSupabaseClient } from '@/lib/supabase-db';
import { Card,  } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
    Loader2, Map, Brain, BrainCircuit, LogOut, Settings, Globe, Wand2,
    Pencil, Edit2, Check, X, Trophy, Target, Lock, ChevronRight, Sparkles, Copy, Key, RefreshCw, Activity,
    BookOpen, BarChart3, Zap, Layers, Video, Image as ImageIcon, ChevronLeft, ExternalLink, Library, Clock, FileText, TrendingUp
} from 'lucide-react';
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import { useToast } from '@/hooks/use-toast';
import { FAQSection } from '@/components/faq-section';
import { PROFILE_FAQS } from '@/data/faq';
import { languages } from '@/lib/languages';
import { format } from 'date-fns';
import { 
    syncUserStatisticsAction, 
    checkPollenBalanceAction,
} from '@/app/actions';
import { CompactModelSelector } from '@/components/model-selector';
import { Eye, EyeOff } from 'lucide-react';
import { getUserImageSettings, saveUserApiKey, deleteUserApiKey, saveUserOpenRouterKey, deleteUserOpenRouterKey, saveUserNvidiaKey, deleteUserNvidiaKey, saveUserFreeLlmApiConfig, deleteUserFreeLlmApiConfig } from '@/lib/supabase-db';
import { useAIConfig } from '@/contexts/ai-config-context';
import { AIProvider } from '@/ai/client-dispatcher';

// Types
// Types
interface UserProfile {
    uid?: string;
    createdAt?: string;
    displayName: string;
    email: string;
    photoURL?: string;
    activeBadgeId?: string;
    preferences: {
        preferredLanguage: string;
        defaultAIPersona: string;
        defaultDepth?: string;
        defaultExplanationMode?: string;
        autoGenerateImages?: boolean;
        deepExpansionMode?: boolean;
        defaultMapView?: string;
        autoSaveFrequency?: number;
    };
    statistics: {
        totalMapsCreated: number;
        totalNestedExpansions: number;
        totalImagesGenerated: number;
        totalStudyTimeMinutes: number;
        currentStreak: number;
        longestStreak: number;
        lastActiveDate: string;
        totalNodes?: number;
    };
    goals?: {
        weeklyMapGoal: number;
        monthlyMapGoal: number;
    };
    activity?: Record<string, {
        mapsCreated?: number;
        nestedExpansions?: number;
        imagesGenerated?: number;
        studyTimeMinutes?: number;
        nodesCreated?: number;
    }>;
    apiSettings?: {
        provider?: AIProvider;
        imageProvider?: 'pollinations';
        pollinationsModel?: string;
        pollinationsApiKey?: string;
        openrouterApiKey?: string;
        nvidiaApiKey?: string;
        freellmapiApiKey?: string;
        freellmapiBaseUrl?: string;
        imageModel?: string;
        textModel?: string;
    };
}
function ProfileContent() {
    const router = useRouter();
    const { user, signOut, resetPassword: authResetPassword } = useAuth();
    const supabase = getSupabaseClient();
    const { config, pollenBalance, refreshBalance, updateConfig } = useAIConfig();
    const { toast } = useToast();
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [loading, setLoading] = useState(true);
    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [activeMapsCount, setActiveMapsCount] = useState(0);
    const [userMaps, setUserMaps] = useState<any[]>([]);
    const [isLoadingMaps] = useState(false);
    const [, setChatCount] = useState<number | null>(null);
    const [isEditing, setIsEditing] = useState(false);
    const [editName, setEditName] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const searchParams = useSearchParams();
    const [activeTab, setActiveTab] = useState<'overview' | 'lab' | 'preferences' | 'security'>(
        (searchParams.get('tab') as 'overview' | 'lab' | 'preferences' | 'security') || 'overview'
    );
    const isSetupMode = searchParams.get('setup') === 'true';
    const [isSyncing, setIsSyncing] = useState(false);
    const [showApiKey, setShowApiKey] = useState(false);
    const [preferredModel, setPreferredModel] = useState('flux');
    const [preferredTextModel, setPreferredTextModel] = useState('openai');
    const [isSavingKey, setIsSavingKey] = useState(false);
    const [apiKeyInput, setApiKeyInput] = useState('');
    const [openRouterKeyInput, setOpenRouterKeyInput] = useState('');
    const [showOpenRouterKey, setShowOpenRouterKey] = useState(false);
    const [nvidiaKeyInput, setNvidiaKeyInput] = useState('');
    const [showNvidiaKey, setShowNvidiaKey] = useState(false);
    const [freellmapiKeyInput, setFreellmapiKeyInput] = useState('');
    const [freellmapiBaseUrlInput, setFreellmapiBaseUrlInput] = useState('http://127.0.0.1:31415/v1');
    const [showFreellmapiKey, setShowFreellmapiKey] = useState(false);
    const [isTestingFreellmapi, setIsTestingFreellmapi] = useState(false);
    const [userHeatmapMonth, setUserHeatmapMonth] = useState<Date>(new Date());
    const [selectedSourceMap, setSelectedSourceMap] = useState<any | null>(null);
    const configRef = useRef(config);
    useEffect(() => {
        configRef.current = config;
    }, [config]);

    // Capture Pollinations ENTER token redirect from URL query parameters
    useEffect(() => {
        const token = searchParams.get('token');
        if (!token || !user) return;
        let active = true;
        (async () => {
            await Promise.resolve();
            if (!active) return;
            setIsSavingKey(true);
            try {
                await saveUserApiKey(supabase, user.id, token, preferredModel, preferredTextModel);
                if (!active) return;
                updateConfig({ pollinationsApiKey: token });
                setApiKeyInput(token);
                setProfile(prev => {
                    if (!prev) return null;
                    return {
                        ...prev,
                        apiSettings: {
                            ...prev?.apiSettings,
                            pollinationsApiKey: token,
                        }
                    };
                });
                toast({ title: 'Success', description: 'Pollinations key connected successfully.' });
                const url = new URL(window.location.href);
                url.searchParams.delete('token');
                window.history.replaceState({}, '', url.toString());
            } catch (err) {
                console.error('Error saving Pollinations token:', err);
                toast({ variant: 'destructive', title: 'Connection Error', description: 'Failed to save Pollinations token.' });
            } finally {
                if (active) setIsSavingKey(false);
            }
        })();
        return () => { active = false; };
    }, [searchParams, user, supabase, preferredModel, preferredTextModel, updateConfig, toast]);

    // Load profile data
    useEffect(() => {
        if (!user) {
            return;
        }
        let active = true;

        const setupListeners = async () => {
            try {
                // Fetch unified user profile from user_profiles (single source of truth)
                const { data: profileData, error: profileError } = await supabase
                    .from('user_profiles')
                    .select('*')
                    .eq('user_id', user.id)
                    .single();

                if (!active) return;

                if (profileError && profileError.code !== 'PGRST116') {
                    console.error('📊 [Profile] Fetch Error Detail:', {
                        message: profileError.message,
                        code: profileError.code,
                    });
                }

                if (profileData) {
                    const mappedData = mapUserProfileRow(profileData) as Record<string, unknown>;
                    setProfile({ ...mappedData, preferences: { ...(mappedData.preferences as UserProfile['preferences']), ...readMapPreferences(profileData.preferences) } } as UserProfile);
                    setEditName(mappedData.displayName as string);
                } else {
                    const defaultData: UserProfile = {
                        displayName: user.displayName || 'Explorer',
                        email: user.email || '',
                        photoURL: undefined,
                        createdAt: undefined,
                        preferences: {
                            preferredLanguage: 'en',
                            defaultAIPersona: 'teacher',
                            defaultDepth: 'auto',
                            autoGenerateImages: false,
                            deepExpansionMode: false,
                        },
                        apiSettings: {
                            provider: 'pollinations',
                            imageProvider: 'pollinations',
                            pollinationsModel: '',
                            pollinationsApiKey: '',
                        },
                        statistics: {
                            totalMapsCreated: 0,
                            totalNestedExpansions: 0,
                            totalImagesGenerated: 0,
                            totalStudyTimeMinutes: 0,
                            currentStreak: 0,
                            longestStreak: 0,
                            lastActiveDate: '',
                            totalNodes: 0,
                        },
                    };
                    setProfile(defaultData);
                    setEditName(defaultData.displayName);
                }

                const currentConfig = configRef.current;
                getUserImageSettings(supabase, user.id).then(settings => {
                    if (!active || !settings) return;
                    setApiKeyInput(settings.pollinationsApiKey || '');
                    setOpenRouterKeyInput(settings.openrouterApiKey || '');
                    setNvidiaKeyInput(settings.nvidiaApiKey || '');
                    setFreellmapiKeyInput(settings.freellmapiApiKey || currentConfig.freellmapiApiKey || '');
                    setFreellmapiBaseUrlInput(settings.freellmapiBaseUrl || currentConfig.freellmapiBaseUrl || 'http://127.0.0.1:31415/v1');

                    let prefModel = settings.preferredModel || 'flux';
                    if (prefModel === 'flux-pro' || prefModel === 'klein-large') prefModel = 'flux';
                    setPreferredModel(prefModel);
                    setPreferredTextModel(settings.textModel || 'openai');

                    setProfile(prev => {
                        if (!prev) return null;
                        return {
                            ...prev,
                            apiSettings: {
                                provider: currentConfig.provider,
                                imageProvider: 'pollinations',
                                pollinationsApiKey: settings.pollinationsApiKey || '',
                                openrouterApiKey: settings.openrouterApiKey || '',
                                nvidiaApiKey: settings.nvidiaApiKey || '',
                                freellmapiApiKey: settings.freellmapiApiKey || currentConfig.freellmapiApiKey || '',
                                freellmapiBaseUrl: settings.freellmapiBaseUrl || currentConfig.freellmapiBaseUrl || 'http://127.0.0.1:31415/v1',
                                imageModel: prefModel,
                                textModel: settings.textModel || 'openai',
                            }
                        };
                    });
                });

                const { data: mapsData } = await supabase
                    .from('mindmaps')
                    .select('id, topic, created_at, updated_at, node_count, is_sub_map, source_file_type, mode, depth, ai_persona, source_url')
                    .eq('user_id', user.id)
                    .order('updated_at', { ascending: false });

                if (!active) return;

                if (mapsData) {
                    const maps = mapMindMapRows(mapsData);
                    const rootMaps = maps.filter(m => !m.isSubMap);
                    setActiveMapsCount(rootMaps.length);
                    setUserMaps(maps);
                }

                const { count: chatCount } = await supabase
                    .from('chat_sessions')
                    .select('id', { count: 'exact', head: true })
                    .eq('user_id', user.id);
                if (active) {
                    setChatCount(chatCount || 0);
                    setLoading(false);
                }
            } catch {
                if (active) {
                    toast({ variant: 'destructive', title: 'Error', description: 'Could not load your profile.' });
                    setLoading(false);
                }
            }
        };

        setupListeners();
        return () => { active = false; };
    }, [user, supabase, toast]);

    const [savingPreference, setSavingPreference] = useState(false);
    const savingPreferenceRef = useRef(false);
    const savePreference = async (key: 'preferredLanguage' | 'defaultAIPersona' | 'defaultMapView' | 'defaultDepth', value: string) => {
        if (!user || savingPreferenceRef.current) return;
        savingPreferenceRef.current = true;
        setSavingPreference(true);
        try {
            const mapPreferences = await saveAccountProfilePreference(supabase, user.id, key, value);
            setProfile(prev => prev ? { ...prev, preferences: { ...prev.preferences, [key]: value, ...mapPreferences } } : prev);
            if (key === 'preferredLanguage' || key === 'defaultAIPersona') {
                // Legacy consumers of users.preferences still read these two existing options.
                const { data: legacy, error } = await supabase.from('users').select('preferences').eq('id', user.id).maybeSingle();
                if (!error && legacy) {
                    const alias = key === 'preferredLanguage' ? 'preferred_language' : 'default_ai_persona';
                    await supabase.from('users').update({ preferences: { ...legacy.preferences, [key]: value, [alias]: value } }).eq('id', user.id);
                }
            }
            toast({ title: 'Preference saved' });
        } catch {
            toast({ variant: 'destructive', title: 'Could not save preference', description: 'Your previous preference is still selected. Try again.' });
        } finally {
            savingPreferenceRef.current = false;
            setSavingPreference(false);
        }
    };



    const saveDisplayName = async () => {
        if (!user || !editName.trim()) return;
        setIsSaving(true);
        try {
            await Promise.all([
                supabase.from('users').update({ display_name: editName.trim() }).eq('id', user.id),
                supabase.from('user_profiles').update({ display_name: editName.trim() }).eq('user_id', user.id),
            ]);
            setIsEditing(false);
            setProfile(prev => prev ? { ...prev, displayName: editName.trim() } : prev);
            toast({ title: 'Saved', description: 'Your name has been updated.' });
        } catch (error) {
            console.error('Error saving name:', error);
            toast({ variant: 'destructive', title: 'Error', description: 'Failed to save name' });
        } finally {
            setIsSaving(false);
        }
    };


    // Auto-fetch balance when profile loads with an existing key
    useEffect(() => {
        const key = profile?.apiSettings?.pollinationsApiKey;
        if (key && user?.id) {
            refreshBalance(key).catch(() => {});
        }
    }, [profile?.apiSettings?.pollinationsApiKey, user?.id, refreshBalance]);

    const handleSaveApiKey = async () => {
        if (!user || !apiKeyInput.trim()) {
            toast({ variant: 'destructive', title: 'Input Required', description: 'Please enter an API key first.' });
            return;
        }

        setIsSavingKey(true);
        try {
            // 1. Verify the key first by checking balance
            const result = await checkPollenBalanceAction({
                apiKey: apiKeyInput.trim(),
                userId: user.id,
            });

            if (result.error || result.balance === null) {
                toast({ 
                    variant: 'destructive', 
                    title: 'Verification Failed', 
                    description: result.error || 'Invalid API key or network error.' 
                });
                return;
            }

            // 2. If valid, save the key
            await saveUserApiKey(supabase, user.id, apiKeyInput.trim(), preferredModel, preferredTextModel);
            
            // 3. Update global balance state immediately
            await refreshBalance(apiKeyInput.trim());

            // 4. Update local profile state
            setProfile(prev => {
                if (!prev) return null;
                return {
                    ...prev,
                    apiSettings: {
                        ...prev.apiSettings,
                        pollinationsApiKey: apiKeyInput.trim(),
                    }
                };
            });
            
            toast({ 
                title: 'Success', 
                description: `API Key verified and saved. Balance: ${result.balance.toLocaleString()} Pollen` 
            });

        } catch (error: any) {
            console.error('Error verifying/saving API key:', error);
            toast({ variant: 'destructive', title: 'Error', description: error.message || 'Failed to process request.' });
        } finally {
            setIsSavingKey(false);
        }
    };

    const handleDisconnectApiKey = async () => {
        if (!user) return;
        setIsSavingKey(true);
        try {
            await deleteUserApiKey(supabase, user.id);
            setApiKeyInput('');
            updateConfig({ pollinationsApiKey: '' });
            await refreshBalance('');
            
            setProfile(prev => {
                if (!prev) return null;
                return {
                    ...prev,
                    apiSettings: {
                        ...prev.apiSettings,
                        pollinationsApiKey: '',
                    }
                };
            });
            
            toast({ 
                title: 'Success', 
                description: 'API Key disconnected. Falling back to default system key.' 
            });
        } catch (error: any) {
            console.error('Error disconnecting API key:', error);
            toast({ variant: 'destructive', title: 'Error', description: error.message || 'Failed to disconnect key.' });
        } finally {
            setIsSavingKey(false);
        }
    };

    const handleSaveOpenRouterKey = async () => {
        if (!user || !openRouterKeyInput.trim()) {
            toast({ variant: 'destructive', title: 'Input Required', description: 'Please enter an OpenRouter key first.' });
            return;
        }

        setIsSavingKey(true);
        try {
            await saveUserOpenRouterKey(supabase, user.id, openRouterKeyInput.trim());
            updateConfig({ openrouterApiKey: openRouterKeyInput.trim() });
            
            setProfile(prev => {
                if (!prev) return null;
                return {
                    ...prev,
                    apiSettings: {
                        ...prev.apiSettings,
                        openrouterApiKey: openRouterKeyInput.trim(),
                    }
                };
            });
            
            toast({ 
                title: 'Success', 
                description: 'OpenRouter API Key saved successfully.' 
            });

        } catch (error: any) {
            console.error('Error saving OpenRouter API key:', error);
            toast({ variant: 'destructive', title: 'Error', description: error.message || 'Failed to save OpenRouter key.' });
        } finally {
            setIsSavingKey(false);
        }
    };

    const handleDisconnectOpenRouterKey = async () => {
        if (!user) return;
        setIsSavingKey(true);
        try {
            await deleteUserOpenRouterKey(supabase, user.id);
            setOpenRouterKeyInput('');
            updateConfig({ openrouterApiKey: '' });
            
            setProfile(prev => {
                if (!prev) return null;
                return {
                    ...prev,
                    apiSettings: {
                        ...prev.apiSettings,
                        openrouterApiKey: '',
                    }
                };
            });
            
            toast({ 
                title: 'Success', 
                description: 'OpenRouter API Key disconnected.' 
            });
        } catch (error: any) {
            console.error('Error disconnecting OpenRouter API key:', error);
            toast({ variant: 'destructive', title: 'Error', description: error.message || 'Failed to disconnect key.' });
        } finally {
            setIsSavingKey(false);
        }
    };

    const handleSaveNvidiaKey = async () => {
        if (!user || !nvidiaKeyInput.trim()) {
            toast({ variant: 'destructive', title: 'Input Required', description: 'Please enter an NVIDIA key first.' });
            return;
        }

        setIsSavingKey(true);
        try {
            await saveUserNvidiaKey(supabase, user.id, nvidiaKeyInput.trim());
            updateConfig({ nvidiaApiKey: nvidiaKeyInput.trim() });
            
            setProfile(prev => {
                if (!prev) return null;
                return {
                    ...prev,
                    apiSettings: {
                        ...prev.apiSettings,
                        nvidiaApiKey: nvidiaKeyInput.trim(),
                    }
                };
            });
            
            toast({ 
                title: 'Success', 
                description: 'NVIDIA API Key saved successfully.' 
            });

        } catch (error: any) {
            console.error('Error saving NVIDIA API key:', error);
            toast({ variant: 'destructive', title: 'Error', description: error.message || 'Failed to save NVIDIA key.' });
        } finally {
            setIsSavingKey(false);
        }
    };

    const handleDisconnectNvidiaKey = async () => {
        if (!user) return;
        setIsSavingKey(true);
        try {
            await deleteUserNvidiaKey(supabase, user.id);
            setNvidiaKeyInput('');
            updateConfig({ nvidiaApiKey: '' });
            
            setProfile(prev => {
                if (!prev) return null;
                return {
                    ...prev,
                    apiSettings: {
                        ...prev.apiSettings,
                        nvidiaApiKey: '',
                    }
                };
            });
            
            toast({ 
                title: 'Success', 
                description: 'NVIDIA API Key disconnected.' 
            });
        } catch (error: any) {
            console.error('Error disconnecting NVIDIA API key:', error);
            toast({ variant: 'destructive', title: 'Error', description: error.message || 'Failed to disconnect key.' });
        } finally {
            setIsSavingKey(false);
        }
    };

    const handleSaveFreellmapiConfig = async () => {
        if (!user || !freellmapiKeyInput.trim()) {
            toast({ variant: 'destructive', title: 'Input Required', description: 'Please enter a FreeLLMAPI key first.' });
            return;
        }

        const cleanKey = freellmapiKeyInput.trim();
        const cleanBaseUrl = (freellmapiBaseUrlInput.trim() || 'http://127.0.0.1:31415/v1').replace(/\/+$/, '');

        setIsSavingKey(true);
        try {
            await saveUserFreeLlmApiConfig(supabase, user.id, cleanKey, cleanBaseUrl);
            updateConfig({
                freellmapiApiKey: cleanKey,
                freellmapiBaseUrl: cleanBaseUrl,
            });

            setProfile(prev => {
                if (!prev) return null;
                return {
                    ...prev,
                    apiSettings: {
                        ...prev.apiSettings,
                        freellmapiApiKey: cleanKey,
                        freellmapiBaseUrl: cleanBaseUrl,
                    }
                };
            });

            toast({
                title: 'Success',
                description: 'FreeLLMAPI configuration saved.'
            });
        } catch (error: any) {
            console.error('Error saving FreeLLMAPI config:', error);
            toast({ variant: 'destructive', title: 'Error', description: error.message || 'Failed to save FreeLLMAPI config.' });
        } finally {
            setIsSavingKey(false);
        }
    };

    const handleDisconnectFreellmapiConfig = async () => {
        if (!user) return;
        setIsSavingKey(true);
        try {
            await deleteUserFreeLlmApiConfig(supabase, user.id);
            setFreellmapiKeyInput('');
            updateConfig({ freellmapiApiKey: '' });

            setProfile(prev => {
                if (!prev) return null;
                return {
                    ...prev,
                    apiSettings: {
                        ...prev.apiSettings,
                        freellmapiApiKey: '',
                    }
                };
            });

            toast({
                title: 'Success',
                description: 'FreeLLMAPI key disconnected (server env fallback still active if configured).'
            });
        } catch (error: any) {
            console.error('Error disconnecting FreeLLMAPI key:', error);
            toast({ variant: 'destructive', title: 'Error', description: error.message || 'Failed to disconnect key.' });
        } finally {
            setIsSavingKey(false);
        }
    };

    const handleTestFreellmapiConnection = async () => {
        setIsTestingFreellmapi(true);
        try {
            const res = await fetch('/api/health/ai?provider=freellmapi');
            const data = await res.json();
            if (data.status === 'healthy') {
                toast({
                    title: 'FreeLLMAPI Connected',
                    description: `${data.availableModels ?? 0} models ready (${data.latencyMs}ms).`,
                });
            } else {
                toast({
                    variant: 'destructive',
                    title: 'FreeLLMAPI Unreachable',
                    description: data.error || 'Ensure FreeLLMAPI is running locally.',
                });
            }
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Connection Test Failed',
                description: error?.message || 'Could not reach /api/health/ai.',
            });
        } finally {
            setIsTestingFreellmapi(false);
        }
    };

    const handleSaveTextModelPreference = async (modelId: string) => {
        if (!user) return;
        setIsSavingKey(true);
        try {
            setPreferredTextModel(modelId);
            updateConfig({ textModel: modelId });
            await saveUserApiKey(supabase, user.id, apiKeyInput, preferredModel, modelId);
            toast({ title: 'Intelligence Preference Saved', description: `Core AI model set to ${modelId}` });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSavingKey(false);
        }
    };

    const handleLogout = async () => {
        try {
            await signOut();
            router.push('/');
        } catch (error) {
            console.error("Logout error:", error);
            toast({ variant: 'destructive', title: 'Error', description: 'Failed to sign out' });
        }
    };

    const handleSyncStatus = async () => {
        if (!user || isSyncing) return;
        setIsSyncing(true);
        try {
            const result = await syncUserStatisticsAction(user.id);
            if (result.success) {
                const { data: profileData } = await supabase.from('user_profiles').select('*').eq('user_id', user.id).single();
                if (profileData) {
                    const mappedProfile = mapUserProfileRow(profileData) as Record<string, unknown>;
                    setProfile({ ...mappedProfile, preferences: { ...(mappedProfile.preferences as UserProfile['preferences']), ...readMapPreferences(profileData.preferences) } } as UserProfile);
                    setEditName(mappedProfile.displayName as string);
                }
                
                const { data: mapsData } = await supabase
                    .from('mindmaps')
                    .select('id, topic, created_at, updated_at, node_count, is_sub_map, source_file_type, mode, depth, ai_persona, source_url')
                    .eq('user_id', user.id)
                    .order('updated_at', { ascending: false });

                if (mapsData) {
                    const maps = mapMindMapRows(mapsData);
                    const rootMaps = maps.filter(m => !m.isSubMap);
                    setActiveMapsCount(rootMaps.length);
                    setUserMaps(maps);
                }

                toast({
                    title: "Stats Updated",
                    description: "Your learning statistics have been recalculated.",
                });
            } else {
                throw new Error(result.error || "Failed to sync");
            }
        } catch (error: any) {
            console.error('Sync failed:', error);
            toast({
                title: "Sync Failed",
                description: error.message || "An error occurred while syncing your statistics.",
                variant: "destructive"
            });
        } finally {
            setIsSyncing(false);
        }
    };

    if (user && loading) {
        return (
            <div role="status" aria-live="polite" className="min-h-screen bg-background flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-accent" aria-hidden="true" />
                <span className="sr-only">Loading your profile...</span>
            </div>
        );
    }

    if (!user || !profile) {
        return (
            <div className="min-h-[calc(100dvh-var(--navbar-height))] bg-background flex items-center justify-center p-4 relative overflow-hidden">
                <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="max-w-md w-full"
                >
                    <Card className="clay-card rounded-3xl p-6 sm:p-8 text-center overflow-hidden relative">
                        <div className="h-16 w-16 bg-primary/15 border border-primary/25 rounded-2xl flex items-center justify-center mx-auto mb-6">
                            <Lock className="h-8 w-8 text-accent" aria-hidden="true" />
                        </div>

                        <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-3 tracking-tight">Sign in to view your profile</h1>
                        <p className="text-muted-foreground mb-8 leading-relaxed text-sm sm:text-base">
                            Your learning stats, saved settings, and AI keys are tied to your account.
                        </p>

                        <div className="grid grid-cols-1 gap-3">
                            <Button
                                asChild
                                className="h-12 rounded-xl font-bold text-base"
                            >
                                <Link href="/login?redirect=%2Fprofile">Sign In to MindScape</Link>
                            </Button>
                            <Button
                                variant="ghost"
                                onClick={() => router.push('/')}
                                className="h-11 rounded-xl text-muted-foreground hover:text-foreground font-semibold text-sm"
                            >
                                Back to Home
                            </Button>
                        </div>
                    </Card>
                </motion.div>
            </div>
        );
    }

    const memberSince = profile?.createdAt
        ? format(new Date(profile.createdAt), 'MMM yyyy')
        : 'New';

    const stats = {
        currentMaps: activeMapsCount,
        totalMapsCreated: profile.statistics.totalMapsCreated || 0,
        streak: profile.statistics.currentStreak,
        longestStreak: profile.statistics.longestStreak || 0,
        nodes: profile.statistics.totalNodes || 0,
        expansions: profile.statistics.totalNestedExpansions || 0,
        images: profile.statistics.totalImagesGenerated || 0,
        studyMinutes: profile.statistics.totalStudyTimeMinutes || 0,
        lastActiveDate: profile.statistics.lastActiveDate || '',
        weeklyGoal: profile.goals?.weeklyMapGoal || 5,
        avgNodesPerMap: activeMapsCount > 0 
            ? Math.round((userMaps.reduce((acc, m) => acc + (m.nodeCount || 0), 0)) / activeMapsCount) 
            : 0,
    };

    
    // Last active label

    // Build 84-day heatmap grid (12 weeks) from activity log

    // Helper for duration formatting
    const formatDuration = (minutes: number | undefined | null) => {
        if (!minutes || isNaN(minutes)) return '0m';
        const hours = Math.floor(minutes / 60);
        const mins = minutes % 60;
        if (hours === 0) return `${mins}m`;
        return `${hours}h ${mins}m`;
    };

    // Helper for navigation items
    const navItems = [
        { id: 'overview', label: 'Dashboard', icon: Brain, desc: 'Your learning metrics and activity history' },
        { id: 'lab', label: 'AI Lab', icon: Sparkles, desc: 'One compatible AI connection is enough. Add a key here if a shared provider is unavailable or you want your own connection.' },
        { id: 'preferences', label: 'Preferences', icon: Settings, desc: 'Customize your MindScape experience' },
        { id: 'security', label: 'Security', icon: Lock, desc: 'Manage your personal access keys' },
    ] as const;

    return (
        <div className="min-h-[calc(100dvh-var(--navbar-height))] lg:h-[calc(100dvh-var(--navbar-height))] bg-background text-foreground flex flex-col lg:flex-row lg:overflow-hidden selection:bg-primary/30 font-sans">
            {/* Welcome Setup Dialog for New Users */}
            {isSetupMode && !profile?.displayName && !isEditing && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
                    <div className="relative w-full max-w-md mx-4 rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-2xl">
                        <div className="text-center mb-8">
                            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-purple-600 to-violet-500 mb-4">
                                <Sparkles className="w-8 h-8 text-white" aria-hidden="true" />
                            </div>
                            <h2 className="text-2xl font-bold text-foreground mb-2">Welcome to MindScape!</h2>
                            <p className="text-muted-foreground">Let&apos;s set up your profile. What should we call you?</p>
                        </div>
                        
                        <div className="space-y-4">
                            <div>
                                <label htmlFor="setup-display-name" className="text-sm font-medium text-foreground mb-2 block">Your Name</label>
                                <Input
                                    id="setup-display-name"
                                    type="text"
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    placeholder="Enter your name"
                                    className="h-12 bg-background/60 border-border text-foreground placeholder:text-muted-foreground"
                                    autoFocus
                                />
                            </div>
                            
                            <Button
                                onClick={async () => {
                                    if (!editName.trim()) {
                                        toast({ variant: 'destructive', title: 'Name required', description: 'Please enter your name.' });
                                        return;
                                    }
                                    setIsSaving(true);
                                    try {
                                        await Promise.all([
                                            supabase.from('users').update({ display_name: editName.trim() }).eq('id', user!.id),
                                            supabase.from('user_profiles').update({ display_name: editName.trim() }).eq('user_id', user!.id),
                                        ]);
                                        toast({ title: 'Profile saved!', description: 'Welcome to MindScape!' });
                                        setProfile((prev: any) => prev ? { ...prev, displayName: editName.trim() } : prev);
                                        router.replace('/profile');
                                    } catch (error) {
                                        console.error('Error saving name:', error);
                                        toast({ variant: 'destructive', title: 'Error', description: 'Failed to save name' });
                                    } finally {
                                        setIsSaving(false);
                                    }
                                }}
                                disabled={isSaving || !editName.trim()}
                                className="w-full h-12 bg-gradient-to-r from-purple-600 to-purple-400 hover:from-purple-700 hover:to-purple-500 text-white font-semibold"
                            >
                                {isSaving ? (
                                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                                ) : (
                                    <>Continue to MindScape</>
                                )}
                            </Button>
                            
                            <p className="text-xs text-center text-zinc-500">
                                You can always change this later in your profile settings.
                            </p>
                        </div>
                    </div>
                </div>
            )}
            
            {/* Sidebar Navigation (Desktop) */}
            <aside aria-label="Profile sections" className="hidden lg:flex w-80 border-r border-border bg-background/60 backdrop-blur-xl flex-col z-20 relative h-full">
                <div className="p-8 flex flex-col h-full overflow-hidden">
                    {/* Identity Card */}
                    <div className="mb-10 shrink-0">
                        <div className="relative group clay-card rounded-3xl p-6 overflow-hidden transition-all duration-300">
                            <div className="flex items-center gap-4 mb-5 relative z-10">
                                <div className="relative group/avatar">
                                    <Avatar className="h-16 w-16 rounded-2xl border-2 border-white/15 p-0.5 relative z-10">
                                        <AvatarImage src={profile.photoURL} alt={profile.displayName} className="rounded-[14px] object-cover" />
                                        <AvatarFallback className="bg-background text-xl font-black text-accent rounded-[14px]">
                                            {profile.displayName?.charAt(0)?.toUpperCase()}
                                        </AvatarFallback>
                                    </Avatar>
                                    <button
                                        type="button"
                                        onClick={() => fileInputRef.current?.click()}
                                        aria-label="Change profile picture"
                                        className="absolute -bottom-2 -right-2 p-1.5 bg-card border border-border rounded-xl text-accent hover:text-white hover:bg-primary transition-colors shadow-md z-20"
                                    >
                                        <Pencil className="h-3 w-3" aria-hidden="true" />
                                    </button>
                                </div>
                                <div className="flex-1 min-w-0">
                                    {isEditing ? (
                                        <div className="flex items-center gap-1.5 bg-black/40 p-1.5 rounded-xl border border-border">
                                            <Input
                                                value={editName}
                                                onChange={(e) => setEditName(e.target.value)}
                                                aria-label="Display name"
                                                className="h-7 text-xs font-bold bg-transparent border-none focus-visible:ring-0 text-foreground p-0 px-1"
                                                autoFocus
                                            />
                                            <div className="flex items-center gap-1 shrink-0">
                                                <button type="button" onClick={saveDisplayName} aria-label="Save name" className="p-1 text-emerald-400 hover:bg-emerald-500/10 rounded-lg transition-colors">
                                                    <Check className="h-3 w-3" aria-hidden="true" />
                                                </button>
                                                <button type="button" onClick={() => setIsEditing(false)} aria-label="Cancel editing name" className="p-1 text-muted-foreground hover:bg-white/5 rounded-lg transition-colors">
                                                    <X className="h-3 w-3" aria-hidden="true" />
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            className="group/name flex items-center gap-2 text-left max-w-full"
                                            onClick={() => setIsEditing(true)}
                                            aria-label="Edit display name"
                                        >
                                            <span className="text-xl font-bold text-foreground truncate tracking-tight">{profile.displayName}</span>
                                            <Edit2 className="h-3 w-3 text-accent opacity-60 group-hover/name:opacity-100 transition-opacity shrink-0" aria-hidden="true" />
                                        </button>
                                    )}
                                    <p className="text-[11px] text-muted-foreground truncate font-medium mt-0.5">{profile.email}</p>
                                </div>
                            </div>

                            <div className="space-y-3 relative z-10">
                                <div className="flex items-center px-1">
                                    <p className="text-[10px] font-bold text-accent uppercase tracking-[0.2em]">Joined {memberSince}</p>
                                </div>
                                <div className="p-3 bg-black/30 rounded-2xl border border-border flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest mb-0.5">User ID</p>
                                        <p className="text-[10px] font-mono text-foreground/80 truncate w-32">{user.id}</p>
                                    </div>
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        aria-label="Copy user ID"
                                        className="h-8 w-8 rounded-xl hover:bg-white/10 text-muted-foreground hover:text-foreground transition-colors shrink-0"
                                        onClick={() => {
                                            navigator.clipboard.writeText(user.id);
                                            toast({ title: "Copied", description: "User ID copied." });
                                        }}
                                    >
                                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Navigation Items */}
                    <nav className="space-y-2 flex-1 pr-2 custom-scrollbar">
                        {navItems.map((item) => {
                            const Icon = item.icon;
                            const isActive = activeTab === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setActiveTab(item.id)}
                                    aria-current={isActive ? 'page' : undefined}
                                    className={`
                                        w-full flex items-center gap-4 p-4 rounded-2xl transition-colors duration-200 relative group
                                        ${isActive
                                            ? 'bg-white/5 text-foreground border border-border'
                                            : 'text-muted-foreground hover:text-foreground hover:bg-white/5'}
                                    `}
                                >
                                    {isActive && (
                                        <div className="absolute left-0 w-1.5 h-6 bg-primary rounded-r-full" />
                                    )}
                                    <div className={`
                                        p-2.5 rounded-xl transition-colors
                                        ${isActive ? 'bg-primary/20 text-accent' : 'bg-transparent'}
                                    `}>
                                        <Icon className="h-5 w-5" aria-hidden="true" />
                                    </div>
                                    <div className="text-left">
                                        <p className={`text-sm font-bold tracking-tight ${isActive ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground'}`}>
                                            {item.label}
                                        </p>
                                    </div>
                                    {isActive && <ChevronRight className="h-4 w-4 ml-auto text-accent" aria-hidden="true" />}
                                </button>
                            );
                        })}
                    </nav>

                    {/* Footer Actions */}
                    <div className="pt-6 border-t border-border">
                        <button
                            type="button"
                            onClick={handleLogout}
                            className="w-full flex items-center gap-4 p-4 rounded-2xl transition-colors group text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/20"
                        >
                            <div className="p-2.5 rounded-xl bg-red-500/10 text-red-400">
                                <LogOut className="h-5 w-5" aria-hidden="true" />
                            </div>
                            <p className="text-sm font-bold tracking-tight uppercase">Sign Out</p>
                        </button>
                    </div>
                </div>
            </aside>

            {/* Main Content Area */}
            <div className="flex-1 overflow-y-auto relative z-10 custom-scrollbar">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 lg:px-10">
                    {/* Mobile Tab Switcher */}
                    <nav aria-label="Profile sections" className="lg:hidden flex flex-wrap items-center gap-2 mb-6">
                        {navItems.map((item) => {
                            const Icon = item.icon;
                            const isActive = activeTab === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setActiveTab(item.id)}
                                    aria-current={isActive ? 'page' : undefined}
                                    className={`flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold transition-colors ${
                                        isActive
                                            ? 'clay-pill-active text-white'
                                            : 'clay-btn text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{item.label}</span>
                                </button>
                            );
                        })}
                    </nav>

                    {/* Header Stage */}
                    <header className="mb-8 sm:mb-10 flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-6 relative z-20">
                        <div>
                            <div className="hidden md:block">
                                <div className="flex items-center gap-2 text-accent font-bold text-[10px] uppercase tracking-[0.25em] mb-3">
                                    <span className="opacity-70">Profile</span>
                                    <ChevronRight className="h-2.5 w-2.5 opacity-50" aria-hidden="true" />
                                    <span className="px-2 py-0.5 bg-primary/15 rounded-full border border-primary/30 text-accent">
                                        {activeTab === 'overview' ? 'DASHBOARD' : navItems.find(i => i.id === activeTab)?.label?.toUpperCase()}
                                    </span>
                                </div>
                            </div>
                            <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-foreground mb-2 leading-none">
                                {navItems.find(i => i.id === activeTab)?.label}
                            </h1>
                            <p className="text-muted-foreground font-medium text-xs sm:text-sm max-w-md leading-relaxed">
                                {navItems.find(i => i.id === activeTab)?.desc}
                            </p>
                        </div>

                        <div className="flex gap-3">
                            <Button
                                variant="outline"
                                className="group h-10 sm:h-11 px-5 rounded-xl font-bold text-xs uppercase tracking-wider"
                                onClick={handleSyncStatus}
                                disabled={isSyncing}
                            >
                                {isSyncing ? (
                                    <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                                ) : (
                                    <RefreshCw className="h-3.5 w-3.5 group-hover:rotate-180 transition-transform duration-700" aria-hidden="true" />
                                )}
                                <span className="ml-2">Refresh Stats</span>
                            </Button>
                        </div>
                    </header>

                    {/* Active Section Hub */}
                    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
                        {activeTab === 'overview' && (
                            <div className="space-y-8">
                                {/* Dashboard Stats Grid - 8 Cards in one row */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
                                    {[
                                        { label: 'Current', value: stats.currentMaps, icon: Map, color: 'violet' },
                                        { label: 'All Time', value: stats.totalMapsCreated, icon: Library, color: 'purple' },
                                        { label: 'Expansions', value: stats.expansions || 0, icon: Layers, color: 'indigo' },
                                        { label: 'Nodes', value: stats.nodes || 0, icon: BarChart3, color: 'blue' },
                                        { label: 'Avg Nodes', value: stats.avgNodesPerMap || 0, icon: TrendingUp, color: 'cyan' },
                                        { label: 'Images', value: stats.images || 0, icon: ImageIcon, color: 'pink' },
                                        { label: 'Streak', value: `${stats.streak || 0}d`, icon: Zap, color: 'yellow' },
                                        { label: 'Study', value: formatDuration(stats.studyMinutes), icon: Clock, color: 'emerald' },
                                    ].map((stat) => (
                                        <div 
                                            key={stat.label}                                             className="relative overflow-hidden clay-inset p-3 rounded-xl transition-all duration-300 group flex flex-col gap-2"
                                        >
                                            <div className={`absolute top-0 right-0 w-12 h-12 bg-${stat.color}-500/5 rounded-full blur-xl group-hover:bg-${stat.color}-500/10 transition-colors`} />
                                            <div className="relative flex items-center gap-2">
                                                <div className={`p-1.5 rounded-lg bg-${stat.color}-500/10 border border-${stat.color}-500/20 transition-transform group-hover:scale-110 duration-500`}>
                                                    <stat.icon className={`h-3 w-3 text-${stat.color}-400`} />
                                                </div>
                                                <p className="text-[8px] font-black uppercase tracking-wider text-zinc-500 leading-tight">{stat.label}</p>
                                            </div>
                                            <p className="relative text-xl font-black text-white tracking-tighter leading-none">
                                                {stat.value}
                                            </p>
                                        </div>
                                    ))}
                                </div>

                                <div className="space-y-10 pb-20">
                                    {/* Activity Timeline / Heatmap */}
                                    <div className="rounded-2xl bg-zinc-900/60 border border-white/5 p-8 relative overflow-hidden group">
                                        <div className="absolute top-0 right-0 w-64 h-64 bg-violet-600/5 blur-[100px] -translate-y-32 translate-x-32" />
                                        <div className="flex items-center justify-between mb-8 relative z-10">
                                            <div className="flex items-center gap-4">
                                                <div className="p-3 bg-violet-500/10 rounded-2xl border border-violet-500/20">
                                                    <Activity className="h-5 w-5 text-violet-400" />
                                                </div>
                                                <div>
                                                    <h3 className="text-lg font-black text-white tracking-tight">Daily Activity</h3>
                                                    <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">Historical Learning patterns</p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3 bg-zinc-950/50 p-1.5 rounded-xl border border-white/5">
                                                <Button
                                                    variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:bg-white/5"
                                                    aria-label="Previous month"
                                                    onClick={() => setUserHeatmapMonth(new Date(userHeatmapMonth.getFullYear(), userHeatmapMonth.getMonth() - 1, 1))}
                                                >
                                                    <ChevronLeft className="h-4 w-4 text-muted-foreground" />
                                                </Button>
                                                <span className="text-[10px] font-black text-foreground min-w-[110px] text-center uppercase tracking-widest">
                                                    {format(userHeatmapMonth, 'MMMM yyyy')}
                                                </span>
                                                <Button
                                                    variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:bg-white/5"
                                                    aria-label="Next month"
                                                    onClick={() => setUserHeatmapMonth(new Date(userHeatmapMonth.getFullYear(), userHeatmapMonth.getMonth() + 1, 1))}
                                                    disabled={new Date(userHeatmapMonth.getFullYear(), userHeatmapMonth.getMonth() + 1, 1) > new Date()}
                                                >
                                                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                                                </Button>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 mb-6 relative z-10">
                                            <span className="text-[9px] text-zinc-600 font-black uppercase tracking-widest">Less</span>
                                            {['bg-zinc-800', 'bg-violet-900/60', 'bg-violet-700/70', 'bg-violet-500', 'bg-violet-400'].map((c, i) => (
                                                <div key={i} className={`h-3 w-3 rounded-sm ${c} shadow-sm`} />
                                            ))}
                                            <span className="text-[9px] text-zinc-600 font-black uppercase tracking-widest">More</span>
                                        </div>
                                        <TooltipProvider delayDuration={0}>
                                            <div className="grid grid-cols-[repeat(auto-fill,minmax(28px,1fr))] gap-1 relative z-10">
                                                <ActivityHeatmap 
                                                    userActivity={profile.activity || {}} 
                                                    userHeatmapMonth={userHeatmapMonth} 
                                                />
                                            </div>
                                        </TooltipProvider>
                                    </div>

                                    {/* Map Analytics Insights */}
                                    {userMaps.length > 0 && (
                                        <div className="space-y-6">
                                            <div className="flex items-center gap-3 border-l-4 border-violet-500 pl-4 py-1">
                                                <div>
                                                    <h3 className="text-xl font-black text-white tracking-tight uppercase">Mindmap Analytics</h3>
                                                    <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">Deep metrics on your map ecosystem</p>
                                                </div>
                                            </div>
                                            <UserMapAnalytics userMaps={userMaps} />
                                        </div>
                                    )}

                                    {/* Achievements Grid */}
                                    {((profile as any).unlockedAchievements || []).length > 0 && (
                                        <div className="rounded-2xl bg-zinc-900/60 border border-white/5 p-8 relative overflow-hidden group">
                                            <div className="absolute bottom-0 left-0 w-64 h-64 bg-amber-500/5 blur-[100px] translate-y-32 -translate-x-32" />
                                            <div className="flex items-center gap-4 mb-8">
                                                <div className="p-3 bg-amber-500/10 rounded-2xl border border-amber-500/20">
                                                    <Trophy className="h-5 w-5 text-amber-400" />
                                                </div>
                                                <div>
                                                    <h3 className="text-lg font-black text-white tracking-tight">Achievements ({(profile as any).unlockedAchievements.length})</h3>
                                                    <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">Unlocked through your learning journey</p>
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap gap-2.5">
                                                {(profile as any).unlockedAchievements.map((a: string) => (
                                                    <div key={a} className="group/ach hover:scale-105 transition-all cursor-default">
                                                        <Badge className="bg-gradient-to-br from-amber-500/10 to-orange-500/10 hover:from-amber-500/20 hover:to-orange-500/20 border-amber-500/20 text-amber-400 font-black text-[9px] px-3 py-1.5 rounded-xl uppercase tracking-tighter shadow-lg shadow-amber-500/5">
                                                            {a.replace(/_/g, ' ')}
                                                        </Badge>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Mindmaps Governance Table */}
                                    <div className="rounded-2xl bg-zinc-900/60 border border-white/5 p-8 relative overflow-hidden group">
                                        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[1px] bg-gradient-to-r from-transparent via-violet-500/50 to-transparent" />
                                        <div className="flex items-center justify-between mb-8 relative z-10">
                                            <div className="flex items-center gap-4">
                                                <div className="p-3 bg-blue-500/10 rounded-2xl border border-blue-500/20">
                                                    <Library className="h-5 w-5 text-blue-400" />
                                                </div>
                                                <div>
                                                    <h3 className="text-lg font-black text-white tracking-tight">Mindmap Index ({userMaps.length})</h3>
                                                    <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">Manage and access your map library</p>
                                                </div>
                                            </div>
                                        </div>

                                        {isLoadingMaps ? (
                                            <div className="py-20 flex flex-col items-center gap-4">
                                                <Loader2 className="h-8 w-8 animate-spin text-violet-500" />
                                                <p className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">Syncing with Cloud Registry...</p>
                                            </div>
                                        ) : userMaps.length > 0 ? (
                                            <div className="overflow-x-auto -mx-8 px-8 custom-scrollbar">
                                                <table className="w-full">
                                                    <thead>
                                                        <tr className="border-b border-white/5">
                                                            <th className="text-left text-[10px] font-black uppercase text-zinc-500 pb-4 pl-2 tracking-widest">Concept Title</th>
                                                            <th className="text-center text-[10px] font-black uppercase text-zinc-500 pb-4 tracking-widest">Created</th>
                                                            <th className="text-center text-[10px] font-black uppercase text-zinc-500 pb-4 tracking-widest">Nodes</th>
                                                            <th className="text-center text-[10px] font-black uppercase text-zinc-500 pb-4 tracking-widest">Views</th>
                                                            <th className="text-center text-[10px] font-black uppercase text-zinc-500 pb-4 tracking-widest">Source</th>
                                                            <th className="text-center text-[10px] font-black uppercase text-zinc-500 pb-4 tracking-widest">Mode</th>
                                                            <th className="text-center text-[10px] font-black uppercase text-zinc-500 pb-4 tracking-widest">Depth</th>
                                                            <th className="text-center text-[10px] font-black uppercase text-zinc-500 pb-4 tracking-widest">Persona</th>
                                                            <th className="text-right text-[10px] font-black uppercase text-zinc-500 pb-4 pr-2 tracking-widest">Action</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-white/5">
                                                        {userMaps.map(m => (
                                                            <tr key={m.id} className="group/row hover:bg-white/[0.02] transition-colors relative">
                                                                <td className="py-4 pl-2">
                                                                    <div className="flex items-center gap-3">
                                                                        <div className="h-8 w-8 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center shrink-0 group-hover/row:scale-110 transition-transform">
                                                                            <Map className="h-4 w-4 text-violet-400" />
                                                                        </div>
                                                                        <div className="min-w-0">
                                                                            <span className="text-xs font-black text-white truncate max-w-[220px] block group-hover/row:text-violet-400 transition-colors">
                                                                                {m.shortTitle || m.topic || m.title || 'Untitled Map'}
                                                                            </span>
                                                                            <span className="text-[8px] font-bold text-zinc-500 uppercase tracking-widest block mt-0.5">ID: {m.id?.substring(0, 8)}...</span>
                                                                        </div>
                                                                    </div>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <span className="text-[10px] font-bold text-zinc-400 family-mono">
                                                                        {m.createdAt ? format(new Date(m.createdAt), 'dd/MM/yy HH:mm') : '-'}
                                                                    </span>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <span className="px-2 py-1 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[9px] font-black text-blue-400">{m.nodeCount || 0}</span>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <span className="text-[10px] font-bold text-emerald-500 flex items-center justify-center gap-1.5" title="Community Views">
                                                                        <Eye className="h-3.5 w-3.5 text-emerald-600" />{m.publicViews || 0}
                                                                    </span>
                                                                </td>
                                                                {/* Source Column */}
                                                                <td className="py-4 text-center">
                                                                    {(() => {
                                                                        const st = m.sourceFileType || m.sourceType;
                                                                        const isYouTube = m.sourceUrl?.includes('youtube.com') || m.sourceUrl?.includes('youtu.be') || st === 'youtube' || !!m.videoId;
                                                                        const isMulti = st === 'multi';
                                                                        const icon = isYouTube ? '🎥' : st === 'pdf' ? '📄' : st === 'image' ? '🖼️' : st === 'website' || m.sourceUrl ? '🌐' : isMulti ? '📦' : '📝';
                                                                        const color = isYouTube ? 'text-red-400 bg-red-500/10 border-red-500/20 hover:bg-red-500/20' : st === 'pdf' ? 'text-orange-400 bg-orange-500/10 border-orange-500/20 hover:bg-orange-500/20' : st === 'image' ? 'text-pink-400 bg-pink-500/10 border-pink-500/20 hover:bg-pink-500/20' : st === 'website' || m.sourceUrl ? 'text-blue-400 bg-blue-500/10 border-blue-500/20 hover:bg-blue-500/20' : isMulti ? 'text-violet-400 bg-violet-500/10 border-violet-500/20 hover:bg-violet-500/20' : 'text-zinc-400 bg-zinc-500/10 border-zinc-500/20 hover:bg-zinc-500/20';
                                                                        const label = isYouTube ? 'Video' : st === 'pdf' ? 'PDF' : st === 'image' ? 'Image' : st === 'website' || m.sourceUrl ? 'Web' : isMulti ? 'Multi' : 'Text';
                                                                        return (
                                                                            <button
                                                                                onClick={() => setSelectedSourceMap(m)}
                                                                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[9px] font-black uppercase tracking-tighter transition-all ${color}`}
                                                                                title="View source"
                                                                            >
                                                                                <span>{icon}</span>
                                                                                <span>{label}</span>
                                                                            </button>
                                                                        );
                                                                    })()}
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <span className="text-[9px] font-black text-violet-400/80 uppercase tracking-tighter">{m.mode || 'single'}</span>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <span className={`text-[9px] font-black uppercase tracking-tighter ${
                                                                        m.depth === 'deep' ? 'text-blue-400' : m.depth === 'medium' ? 'text-indigo-400' : 'text-violet-400'
                                                                    }`}>{m.depth === 'deep' ? 'DETAILED' : m.depth === 'medium' ? 'BALANCED' : 'QUICK'}</span>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <Badge variant="outline" className="bg-transparent border-zinc-800 text-[8px] font-black uppercase tracking-tighter text-cyan-400">
                                                                        {m.aiPersona || 'Teacher'}
                                                                    </Badge>
                                                                </td>
                                                                <td className="py-4 text-right pr-2">
                                                                    <Button 
                                                                        variant="ghost" size="icon"
                                                                        aria-label={`Open ${m.shortTitle || m.topic || 'mind map'}`}
                                                                        className="h-8 w-8 rounded-lg hover:bg-primary/10 text-muted-foreground hover:text-accent transition-colors"
                                                                        onClick={() => window.open(`/canvas?mapId=${m.id}&ownerId=${user.id}`, '_blank')}
                                                                    >
                                                                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                                                                    </Button>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        ) : (
                                            <div className="py-16 text-center">
                                                <Map className="h-10 w-10 text-muted-foreground mx-auto mb-4" aria-hidden="true" />
                                                <p className="text-sm font-bold text-foreground uppercase tracking-wider">No mind maps yet</p>
                                                <p className="text-xs text-muted-foreground mt-1">Create a mind map on the home page to see it here.</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* ── Source Viewer Dialog ── */}
                        {selectedSourceMap && (
                            <SourceViewerDialog 
                                map={selectedSourceMap} 
                                onClose={() => setSelectedSourceMap(null)} 
                            />
                        )}

                        {activeTab === 'lab' && (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                {/* Neural Link Module */}
                                <div className="space-y-6">                                     <div className="group relative clay-card rounded-[2rem] p-8 h-full overflow-hidden">

                                        <div className="flex items-center gap-4 mb-8 relative z-10">
                                            <div className="p-4 bg-violet-500/10 rounded-2xl border border-violet-500/20 shadow-[0_0_20px_rgba(139,92,246,0.1)]">
                                                <Key className="h-5 w-5 text-violet-400" />
                                            </div>
                                            <div>
                                                <h3 className="text-xl font-black text-white tracking-tight">Access Link</h3>
                                                <p className="text-[9px] text-zinc-500 font-bold uppercase tracking-widest mt-1">Universal Engine Connectivity</p>
                                            </div>
                                        </div>

                                        {/* Provider Selector */}
                                        <div className="space-y-3">
                                            <div className="flex items-center justify-between px-1">
                                                <Label className="text-[8px] font-black uppercase tracking-[0.2em] text-zinc-600">Active Provider</Label>
                                            </div>
                                            <Select 
                                                value={config.provider}
                                                onValueChange={(val: AIProvider) => updateConfig({ provider: val })}
                                            >
                                                <SelectTrigger className="w-full h-16 bg-black/40 border-white/10 rounded-xl px-5 text-xs font-bold transition-all hover:border-white/20">
                                                    <SelectValue>
                                                        <div className="flex items-center gap-3">
                                                            {config.provider === 'freellmapi' ? (
                                                                <>
                                                                    <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/20">
                                                                        <Zap className="h-4 w-4 text-cyan-400" />
                                                                    </div>
                                                                    <div className="text-left">
                                                                        <p className="text-sm font-black text-white">FreeLLMAPI</p>
                                                                        <p className="text-[9px] text-cyan-400 font-bold">Local OpenAI router · Model: auto</p>
                                                                    </div>
                                                                </>
                                                            ) : config.provider === 'nvidia' ? (
                                                                <>
                                                                    <div className="p-2 rounded-lg bg-lime-500/10 border border-lime-500/20">
                                                                        <Brain className="h-4 w-4 text-lime-400" />
                                                                    </div>
                                                                    <div className="text-left">
                                                                        <p className="text-sm font-black text-white">NVIDIA NIM</p>
                                                                        <p className="text-[9px] text-lime-400 font-bold">Llama 3.1 & Nemotron · API Key</p>
                                                                    </div>
                                                                </>
                                                            ) : config.provider === 'openrouter' ? (
                                                                <>
                                                                    <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                                                                        <BrainCircuit className="h-4 w-4 text-emerald-400" />
                                                                    </div>
                                                                    <div className="text-left">
                                                                        <p className="text-sm font-black text-white">OpenRouter</p>
                                                                        <p className="text-[9px] text-emerald-400 font-bold">Gemma 4 · Free model chain</p>
                                                                    </div>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <div className="p-2 rounded-lg bg-violet-500/10 border border-violet-500/20">
                                                                        <Sparkles className="h-4 w-4 text-violet-400" />
                                                                    </div>
                                                                    <div className="text-left">
                                                                        <p className="text-sm font-black text-white">Pollinations</p>
                                                                        <p className="text-[9px] text-violet-400 font-bold">Image & text models</p>
                                                                    </div>
                                                                </>
                                                            )}
                                                        </div>
                                                    </SelectValue>
                                                </SelectTrigger>
                                                <SelectContent className="z-[250] bg-zinc-900 border-zinc-800 rounded-xl min-w-[240px]">
                                                    <SelectItem
                                                        value="freellmapi"
                                                        className="py-3 px-4 text-xs font-bold focus:bg-white/5 focus:text-white rounded-lg cursor-pointer transition-colors"
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20">
                                                                <Zap className="h-4 w-4 text-cyan-400" />
                                                            </div>
                                                            <div className="text-left">
                                                                <p className="text-sm font-black text-white">FreeLLMAPI</p>
                                                                <p className="text-[9px] text-zinc-500 font-bold">Local OpenAI router · Model: auto</p>
                                                            </div>
                                                        </div>
                                                    </SelectItem>
                                                    <SelectItem
                                                        value="nvidia"
                                                        className="py-3 px-4 text-xs font-bold focus:bg-white/5 focus:text-white rounded-lg cursor-pointer transition-colors"
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-1.5 rounded-lg bg-lime-500/10 border border-lime-500/20">
                                                                <Brain className="h-4 w-4 text-lime-400" />
                                                            </div>
                                                            <div className="text-left">
                                                                <p className="text-sm font-black text-white">NVIDIA NIM</p>
                                                                <p className="text-[9px] text-zinc-500 font-bold">Llama 3.1 & Nemotron · Requires API key</p>
                                                            </div>
                                                        </div>
                                                    </SelectItem>
                                                    <SelectItem
                                                        value="openrouter"
                                                        className="py-3 px-4 text-xs font-bold focus:bg-white/5 focus:text-white rounded-lg cursor-pointer transition-colors"
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                                                                <BrainCircuit className="h-4 w-4 text-emerald-400" />
                                                            </div>
                                                            <div className="text-left">
                                                                <p className="text-sm font-black text-white">OpenRouter</p>
                                                                <p className="text-[9px] text-zinc-500 font-bold">Free models · No key needed</p>
                                                            </div>
                                                        </div>
                                                    </SelectItem>
                                                    <SelectItem
                                                        value="pollinations"
                                                        className="py-3 px-4 text-xs font-bold focus:bg-white/5 focus:text-white rounded-lg cursor-pointer transition-colors"
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-1.5 rounded-lg bg-violet-500/10 border border-violet-500/20">
                                                                <Sparkles className="h-4 w-4 text-violet-400" />
                                                            </div>
                                                            <div className="text-left">
                                                                <p className="text-sm font-black text-white">Pollinations</p>
                                                                <p className="text-[9px] text-zinc-500 font-bold">Pollen balance · Requires API key</p>
                                                            </div>
                                                        </div>
                                                    </SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <Separator className="bg-white/5" />

                                        <div className="space-y-6 relative z-10">
                                            {/* FreeLLMAPI Active Configuration */}
                                            {config.provider === 'freellmapi' && (
                                                <div className="space-y-6 animate-fadeIn">
                                                    <div className="p-4 rounded-2xl bg-cyan-500/5 border border-cyan-500/20 flex items-center justify-between gap-4">
                                                        <div className="space-y-1">
                                                            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300">Local OpenAI Router</p>
                                                            <p className="text-xs text-zinc-400">Routes requests through FreeLLMAPI (default model: <span className="font-mono text-cyan-300">auto</span>).</p>
                                                        </div>
                                                        <Button
                                                            type="button"
                                                            onClick={handleTestFreellmapiConnection}
                                                            disabled={isTestingFreellmapi}
                                                            className="h-9 px-4 rounded-xl bg-cyan-600/15 border border-cyan-500/30 text-cyan-300 text-[9px] uppercase font-black hover:bg-cyan-500 hover:text-white shrink-0"
                                                        >
                                                            {isTestingFreellmapi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Test Link"}
                                                        </Button>
                                                    </div>

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between px-1">
                                                            <Label className="text-[8px] font-black uppercase tracking-[0.2em] text-zinc-600">Endpoint Base URL</Label>
                                                        </div>
                                                        <Input
                                                            type="text"
                                                            value={freellmapiBaseUrlInput}
                                                            onChange={(e) => setFreellmapiBaseUrlInput(e.target.value)}
                                                            className="h-12 bg-black/40 border-white/5 rounded-xl px-5 font-mono text-xs text-white placeholder-zinc-700"
                                                            placeholder="http://127.0.0.1:31415/v1"
                                                        />
                                                    </div>

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between px-1">
                                                            <Label className="text-[8px] font-black uppercase tracking-[0.2em] text-zinc-600">FreeLLMAPI Key (Optional if set in env)</Label>
                                                        </div>
                                                        <div className="relative group">
                                                            <Input
                                                                type={showFreellmapiKey ? "text" : "password"}
                                                                value={freellmapiKeyInput}
                                                                onChange={(e) => setFreellmapiKeyInput(e.target.value)}
                                                                className={`h-12 bg-black/40 border-white/5 rounded-xl px-5 font-mono text-xs tracking-widest text-white placeholder-zinc-700 transition-all ${profile.apiSettings?.freellmapiApiKey ? 'pr-[200px]' : 'pr-32'}`}
                                                                placeholder="freellmapi-..."
                                                            />
                                                            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setShowFreellmapiKey(v => !v)}
                                                                    className="h-8 w-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-300 hover:bg-white/5 transition-all"
                                                                >
                                                                    {showFreellmapiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                                                </button>
                                                                {profile.apiSettings?.freellmapiApiKey && (
                                                                    <Button 
                                                                        onClick={handleDisconnectFreellmapiConfig} 
                                                                        disabled={isSavingKey}
                                                                        className="h-8 px-4 rounded-lg bg-red-600/10 border border-red-500/20 text-red-400 text-[8px] uppercase font-black hover:bg-red-500 hover:text-white"
                                                                    >
                                                                        {isSavingKey ? <Loader2 className="h-3 w-3 animate-spin" /> : "Disconnect"}
                                                                    </Button>
                                                                )}
                                                                <Button 
                                                                    onClick={handleSaveFreellmapiConfig} 
                                                                    disabled={isSavingKey}
                                                                    className="h-8 px-4 rounded-lg bg-cyan-600/10 border border-cyan-500/20 text-cyan-400 text-[8px] uppercase font-black hover:bg-cyan-500 hover:text-white"
                                                                >
                                                                    {isSavingKey ? <Loader2 className="h-3 w-3 animate-spin" /> : "Save"}
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Pollinations Active Configuration */}
                                            {config.provider === 'pollinations' && (
                                                <div className="space-y-6 animate-fadeIn">
                                                    {!profile.apiSettings?.pollinationsApiKey && (
                                                        <button
                                                            onClick={() => {
                                                                const params = new URLSearchParams({ 
                                                                    redirect_url: window.location.href,
                                                                    permissions: 'profile,balance,usage,keys,models',
                                                                    scope: 'profile,balance,usage,keys,models',
                                                                    budget: '1000'
                                                                });
                                                                window.location.href = `https://enter.pollinations.ai/authorize?${params}`;
                                                            }}
                                                            className="w-full flex items-center justify-center gap-3 h-14 rounded-2xl bg-gradient-to-r from-violet-600/10 to-pink-600/10 border border-violet-500/20 hover:border-violet-400/50 hover:bg-white/5 transition-all group shadow-xl"
                                                        >
                                                            <Sparkles className="h-4 w-4 text-violet-300 group-hover:scale-110 transition-transform" />
                                                            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-violet-100">Connect to Pollinations</span>
                                                        </button>
                                                    )}

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between px-1">
                                                            <Label className="text-[8px] font-black uppercase tracking-[0.2em] text-zinc-600">Encrypted Token</Label>
                                                        </div>
                                                        <div className="relative group">
                                                            <Input
                                                                type={showApiKey ? "text" : "password"}
                                                                value={apiKeyInput}
                                                                onChange={(e) => setApiKeyInput(e.target.value)}
                                                                className={`h-12 bg-black/40 border-white/5 rounded-xl px-5 font-mono text-xs tracking-widest transition-all ${profile.apiSettings?.pollinationsApiKey ? 'pr-[200px]' : 'pr-32'}`}
                                                                placeholder="sk_..."
                                                            />
                                                            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setShowApiKey(v => !v)}
                                                                    className="h-8 w-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-300 hover:bg-white/5 transition-all"
                                                                >
                                                                    {showApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                                                </button>
                                                                {profile.apiSettings?.pollinationsApiKey && (
                                                                    <Button 
                                                                        onClick={handleDisconnectApiKey} 
                                                                        disabled={isSavingKey}
                                                                        className="h-8 px-4 rounded-lg bg-red-600/10 border border-red-500/20 text-red-400 text-[8px] uppercase font-black hover:bg-red-500 hover:text-white"
                                                                    >
                                                                        {isSavingKey ? <Loader2 className="h-3 w-3 animate-spin" /> : "Disconnect"}
                                                                    </Button>
                                                                )}
                                                                <Button 
                                                                    onClick={handleSaveApiKey} 
                                                                    disabled={isSavingKey}
                                                                    className="h-8 px-4 rounded-lg bg-violet-600/10 border border-violet-500/20 text-violet-400 text-[8px] uppercase font-black hover:bg-violet-500 hover:text-white"
                                                                >
                                                                    {isSavingKey ? <Loader2 className="h-3 w-3 animate-spin" /> : "Verify"}
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="p-5 rounded-2xl bg-black/40 border border-white/5 flex items-center justify-between gap-4 shadow-inner">
                                                        <div className="flex items-center gap-3">
                                                            <div className={`w-2.5 h-2.5 rounded-full ${profile.apiSettings?.pollinationsApiKey ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]' : 'bg-zinc-800'}`} />
                                                            <div className="space-y-0.5">
                                                                <p className="text-[8px] text-zinc-600 uppercase tracking-widest font-black">Pollinations connection</p>
                                                                <p className="text-xs font-black text-white">{profile.apiSettings?.pollinationsApiKey ? 'Connected' : 'Not connected'}</p>
                                                            </div>
                                                        </div>
                                                        <div className="space-y-0.5 text-right">
                                                            <p className="text-[8px] text-zinc-600 uppercase tracking-widest font-black">Pollen</p>
                                                            <p className="text-lg font-black text-white tracking-tighter">{(pollenBalance || 0).toLocaleString()}</p>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            {/* OpenRouter Active Configuration */}
                                            {config.provider === 'openrouter' && (
                                                <div className="space-y-6 animate-fadeIn">
                                                    {!profile.apiSettings?.openrouterApiKey && (
                                                        <a
                                                            href="https://openrouter.ai/keys"
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="w-full flex items-center justify-center gap-3 h-14 rounded-2xl bg-gradient-to-r from-emerald-600/10 to-teal-600/10 border border-emerald-500/20 hover:border-emerald-400/50 hover:bg-white/5 transition-all group shadow-xl text-center"
                                                        >
                                                            <Sparkles className="h-4 w-4 text-emerald-300 group-hover:scale-110 transition-transform" />
                                                            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-100">Get OpenRouter API Key</span>
                                                        </a>
                                                    )}

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between px-1">
                                                            <Label className="text-[8px] font-black uppercase tracking-[0.2em] text-zinc-600">OpenRouter Key (Optional)</Label>
                                                        </div>
                                                        <div className="relative group">
                                                            <Input
                                                                type={showOpenRouterKey ? "text" : "password"}
                                                                value={openRouterKeyInput}
                                                                onChange={(e) => setOpenRouterKeyInput(e.target.value)}
                                                                className={`h-12 bg-black/40 border-white/5 rounded-xl px-5 font-mono text-xs tracking-widest text-white placeholder-zinc-700 transition-all ${profile.apiSettings?.openrouterApiKey ? 'pr-[200px]' : 'pr-32'}`}
                                                                placeholder="sk-or-v1-..."
                                                            />
                                                            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setShowOpenRouterKey(v => !v)}
                                                                    className="h-8 w-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-300 hover:bg-white/5 transition-all"
                                                                >
                                                                    {showOpenRouterKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                                                </button>
                                                                {profile.apiSettings?.openrouterApiKey && (
                                                                    <Button 
                                                                        onClick={handleDisconnectOpenRouterKey} 
                                                                        disabled={isSavingKey}
                                                                        className="h-8 px-4 rounded-lg bg-red-600/10 border border-red-500/20 text-red-400 text-[8px] uppercase font-black hover:bg-red-500 hover:text-white"
                                                                    >
                                                                        {isSavingKey ? <Loader2 className="h-3 w-3 animate-spin" /> : "Disconnect"}
                                                                    </Button>
                                                                )}
                                                                <Button 
                                                                    onClick={handleSaveOpenRouterKey} 
                                                                    disabled={isSavingKey}
                                                                    className="h-8 px-4 rounded-lg bg-emerald-600/10 border border-emerald-500/20 text-emerald-400 text-[8px] uppercase font-black hover:bg-emerald-500 hover:text-white"
                                                                >
                                                                    {isSavingKey ? <Loader2 className="h-3 w-3 animate-spin" /> : "Save"}
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            {/* NVIDIA Active Configuration */}
                                            {config.provider === 'nvidia' && (
                                                <div className="space-y-6 animate-fadeIn">
                                                    {!profile.apiSettings?.nvidiaApiKey && (
                                                        <a
                                                            href="https://build.nvidia.com/settings/api-keys"
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="w-full flex items-center justify-center gap-3 h-14 rounded-2xl bg-gradient-to-r from-lime-600/10 to-green-600/10 border border-lime-500/20 hover:border-lime-400/50 hover:bg-white/5 transition-all group shadow-xl text-center"
                                                        >
                                                            <Sparkles className="h-4 w-4 text-lime-300 group-hover:scale-110 transition-transform" />
                                                            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-lime-100">Get NVIDIA NIM API Key</span>
                                                        </a>
                                                    )}

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between px-1">
                                                            <Label className="text-[8px] font-black uppercase tracking-[0.2em] text-zinc-600">NVIDIA NIM Key (Optional)</Label>
                                                        </div>
                                                        <div className="relative group">
                                                            <Input
                                                                type={showNvidiaKey ? "text" : "password"}
                                                                value={nvidiaKeyInput}
                                                                onChange={(e) => setNvidiaKeyInput(e.target.value)}
                                                                className={`h-12 bg-black/40 border-white/5 rounded-xl px-5 font-mono text-xs tracking-widest text-white placeholder-zinc-700 transition-all ${profile.apiSettings?.nvidiaApiKey ? 'pr-[200px]' : 'pr-32'}`}
                                                                placeholder="nvapi-..."
                                                            />
                                                            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setShowNvidiaKey(v => !v)}
                                                                    className="h-8 w-8 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-300 hover:bg-white/5 transition-all"
                                                                >
                                                                    {showNvidiaKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                                                </button>
                                                                {profile.apiSettings?.nvidiaApiKey && (
                                                                    <Button 
                                                                        onClick={handleDisconnectNvidiaKey} 
                                                                        disabled={isSavingKey}
                                                                        className="h-8 px-4 rounded-lg bg-red-600/10 border border-red-500/20 text-red-400 text-[8px] uppercase font-black hover:bg-red-500 hover:text-white"
                                                                    >
                                                                        {isSavingKey ? <Loader2 className="h-3 w-3 animate-spin" /> : "Disconnect"}
                                                                    </Button>
                                                                )}
                                                                <Button 
                                                                    onClick={handleSaveNvidiaKey} 
                                                                    disabled={isSavingKey}
                                                                    className="h-8 px-4 rounded-lg bg-lime-600/10 border border-lime-500/20 text-lime-400 text-[8px] uppercase font-black hover:bg-lime-500 hover:text-white"
                                                                >
                                                                    {isSavingKey ? <Loader2 className="h-3 w-3 animate-spin" /> : "Save"}
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>                                 <div className="group relative clay-card rounded-[2rem] p-8 h-full overflow-hidden">
                                    <h3 className="text-[9px] font-black uppercase tracking-[0.3em] text-zinc-700 mb-8">System Capabilities</h3>
                                    <div className="space-y-6 relative z-10">
                                        {[
                                            { title: "Priority Link", desc: "Skip global queues instantly.", icon: Target, color: 'text-blue-400' },
                                            { title: "Ultra Fidelity", desc: "Native 4K visual synthesis.", icon: Sparkles, color: 'text-pink-400' },
                                            { title: "Neural Deep", desc: "Higher cognitive depth maps.", icon: Brain, color: 'text-violet-400' },
                                            { title: "Isolated", desc: "Encrypted point-to-point requests.", icon: Lock, color: 'text-emerald-400' }
                                        ].map((item, i) => (
                                            <div key={i} className="flex gap-4 items-start group/item">
                                                <div className="p-3 rounded-xl bg-white/5 border border-white/5 shadow-inner">
                                                    <item.icon className={`h-4 w-4 ${item.color} opacity-60 group-hover/item:opacity-100 transition-opacity`} />
                                                </div>
                                                <div>
                                                    <h4 className="font-black text-sm text-white mb-0.5 tracking-tight">{item.title}</h4>
                                                    <p className="text-[10px] text-zinc-500 leading-tight font-bold tracking-tight">{item.desc}</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'preferences' && (
                            <div className="max-w-6xl mx-auto space-y-10 animate-in fade-in slide-in-from-bottom-4 duration-700">
                                {/* Settings List: Localization, AI Soul, Vision Engine */}
                                <div className="max-w-3xl mx-auto">
                                    <div className="rounded-2xl bg-card border border-border overflow-hidden">
                                        <div className="px-5 sm:px-6 py-4 border-b border-border">
                                            <p className="text-sm font-bold text-foreground">Preferences</p>
                                            <p className="text-xs text-muted-foreground mt-0.5">Choose your default language, AI style, and models</p>
                                        </div>
                                        <div className="divide-y divide-border">
                                            {/* Localization */}
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 hover:bg-white/[0.02] transition-colors">
                                                <div className="flex items-center gap-4">
                                                    <div className="p-2.5 bg-blue-500/10 rounded-xl border border-blue-500/15">
                                                        <Globe className="h-4 w-4 text-blue-400" aria-hidden="true" />
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-bold text-foreground">Language</p>
                                                        <p className="text-xs text-muted-foreground">Default map language</p>
                                                    </div>
                                                </div>
                                                <div className="w-full sm:w-56">
                                                    <Select disabled={savingPreference} value={profile.preferences.preferredLanguage} onValueChange={(v) => savePreference('preferredLanguage', v)}>
                                                        <SelectTrigger aria-label="Default language" className="w-full h-9 bg-background/60 border-border rounded-lg px-3 text-xs font-semibold transition-colors">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent className="bg-popover border-border rounded-xl">
                                                            {languages.map(l => (
                                                                <SelectItem key={l.code} value={l.code} className="py-2.5 text-xs font-bold">{l.name}</SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            </div>

                                            {/* AI Personality */}
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 hover:bg-white/[0.02] transition-colors">
                                                <div className="flex items-center gap-4">
                                                    <div className="p-2.5 bg-primary/15 rounded-xl border border-primary/25">
                                                        <Brain className="h-4 w-4 text-accent" aria-hidden="true" />
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-bold text-foreground">AI Style</p>
                                                        <p className="text-xs text-muted-foreground">Default tone for new maps and Chat.</p>
                                                    </div>
                                                </div>
                                                <div className="w-full sm:w-56">
                                                    <Select disabled={savingPreference} value={normalizeMapPersona(profile.preferences.defaultAIPersona)} onValueChange={(v) => savePreference('defaultAIPersona', v)}>
                                                        <SelectTrigger aria-label="Default AI style" className="w-full h-9 bg-background/60 border-border rounded-lg px-3 text-xs font-semibold transition-colors">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent className="bg-popover border-border rounded-xl">
                                                            {[
                                                                { id: 'teacher', label: 'Teacher' },
                                                                { id: 'concise', label: 'Concise' },
                                                                { id: 'creative', label: 'Creative' },
                                                                { id: 'sage', label: 'Cognitive Sage' },
                                                            ].map(({ id, label }) => (
                                                                <SelectItem key={id} value={id} className="py-2.5 text-xs font-bold">{label}</SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            </div>


                                            <div className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
                                                <div className="flex items-center gap-4">
                                                    <div className="rounded-xl border border-primary/25 bg-primary/15 p-2.5">
                                                        <CanvasActionIcon.Branch className="size-4 text-accent" aria-hidden />
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-bold text-foreground">Default Canvas view</p>
                                                        <p className="text-xs text-muted-foreground">Start standard maps in Explore View or Branch View.</p>
                                                    </div>
                                                </div>
                                                <Select disabled={savingPreference} value={normalizeCanvasView(profile.preferences.defaultMapView)} onValueChange={value => savePreference('defaultMapView', value)}>
                                                    <SelectTrigger aria-label="Default Canvas view" className="h-9 w-full rounded-lg border-border bg-background/60 px-3 text-xs font-semibold sm:w-56"><SelectValue /></SelectTrigger>
                                                    <SelectContent className="rounded-xl border-border bg-popover">
                                                        {CANVAS_VIEW_OPTIONS.map(option => <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>)}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
                                                <div className="flex items-center gap-4">
                                                    <div className="rounded-xl border border-primary/25 bg-primary/15 p-2.5">
                                                        <CanvasActionIcon.MapSummary className="size-4 text-accent" aria-hidden />
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-bold text-foreground">Default map depth</p>
                                                        <p className="text-xs text-muted-foreground">Set the starting detail for new maps. You can change it on Home.</p>
                                                    </div>
                                                </div>
                                                <Select disabled={savingPreference} value={normalizeMapDepth(profile.preferences.defaultDepth)} onValueChange={value => savePreference('defaultDepth', value)}>
                                                    <SelectTrigger aria-label="Default map depth" className="h-9 w-full rounded-lg border-border bg-background/60 px-3 text-xs font-semibold sm:w-56"><SelectValue /></SelectTrigger>
                                                    <SelectContent className="rounded-xl border-border bg-popover">
                                                        {MAP_DEPTH_OPTIONS.map(option => <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>)}
                                                    </SelectContent>
                                                </Select>
                                            </div>

                                            {/* Intelligence Engine */}
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 hover:bg-white/[0.02] transition-colors">
                                                <div className="flex items-center gap-4">
                                                    <div className="p-2.5 bg-indigo-500/10 rounded-xl border border-indigo-500/15">
                                                        <BrainCircuit className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-bold text-foreground">Text Model</p>
                                                        <p className="text-xs text-muted-foreground">Reasoning model</p>
                                                    </div>
                                                </div>
                                                <div className="w-full sm:w-56 flex justify-end">
                                                    {config.provider === 'freellmapi' ? (
                                                        <CompactModelSelector
                                                            type="text"
                                                            value={preferredTextModel || 'auto'}
                                                            onChange={handleSaveTextModelPreference}
                                                            freeOnly={true}
                                                            className="w-full h-9 bg-black/40 border-white/5 rounded-lg px-3 text-xs font-bold truncate"
                                                        />
                                                    ) : config.provider === 'nvidia' ? (
                                                        <div className="flex items-center gap-2 w-full">
                                                            <div className="flex-1 px-3 py-2 bg-lime-500/10 border border-lime-500/20 rounded-lg">
                                                                <div className="flex items-center gap-1.5">
                                                                    <div className="w-1.5 h-1.5 rounded-full bg-lime-400 animate-pulse" />
                                                                    <span className="text-[10px] font-bold text-lime-400 truncate">
                                                                        Nemotron 51B (auto)
                                                                    </span>
                                                                </div>
                                                                <p className="text-[8px] text-lime-500/60 mt-0.5">
                                                                      NVIDIA NIM API active
                                                                </p>
                                                            </div>
                                                        </div>
                                                    ) : config.provider === 'openrouter' ? (
                                                        <div className="flex items-center gap-2 w-full">
                                                            <div className="flex-1 px-3 py-2 bg-emerald-500/10 border border-emerald-500/20 rounded-lg">
                                                                <div className="flex items-center gap-1.5">
                                                                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                                                    <span className="text-[10px] font-bold text-emerald-400 truncate">
                                                                        Gemma 4 (auto)
                                                                    </span>
                                                                </div>
                                                                <p className="text-[8px] text-emerald-500/60 mt-0.5">
                                                                      Free model chain active
                                                                </p>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <CompactModelSelector
                                                            type="text"
                                                            value={preferredTextModel}
                                                            onChange={handleSaveTextModelPreference}
                                                            freeOnly={true}
                                                            className="w-full h-9 bg-black/40 border-white/5 rounded-lg px-3 text-xs font-bold truncate"
                                                        />
                                                    )}
                                                </div>
                                            </div>

                                            {/* Vision Engine */}
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 hover:bg-white/[0.02] transition-colors">
                                                <div className="flex items-center gap-4">
                                                    <div className="p-2.5 bg-pink-500/10 rounded-xl border border-pink-500/15">
                                                        <Wand2 className="h-4 w-4 text-pink-400" aria-hidden="true" />
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-bold text-foreground">Image Model</p>
                                                        <p className="text-xs text-muted-foreground">Choose in Image Studio, separate from your text provider.</p>
                                                    </div>
                                                </div>

                                            </div>
                                        </div>
                                    </div>
                                </div>


                            </div>
                        )}

                        {activeTab === 'security' && (
                            <div className="max-w-3xl mx-auto space-y-6 pb-20">

                                {/* Password & Access */}
                                <div className="rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
                                    <div className="px-6 py-4 border-b border-white/5">
                                        <p className="text-sm font-black text-white">Password & Access</p>
                                        <p className="text-[9px] text-zinc-500 font-bold uppercase tracking-widest mt-0.5">Manage how you sign in</p>
                                    </div>
                                    <div className="divide-y divide-border">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5">
                                            <div className="flex items-center gap-4">
                                                <div className="p-2.5 bg-blue-500/10 rounded-xl border border-blue-500/15">
                                                    <Key className="h-4 w-4 text-blue-400" aria-hidden="true" />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-bold text-foreground">Change Password</p>
                                                    <p className="text-xs text-muted-foreground break-all">Send a reset link to {profile.email}</p>
                                                </div>
                                            </div>
                                            <Button
                                                variant="ghost"
                                                className="h-9 px-4 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-300 hover:bg-blue-500/20 text-xs font-bold uppercase tracking-wider transition-all shrink-0"
                                                onClick={async () => {
                                                    try {
                                                        await authResetPassword(profile.email);
                                                        toast({ title: 'Reset Email Sent', description: 'Check your inbox for the password reset link.' });
                                                    } catch {
                                                        toast({ variant: 'destructive', description: 'Could not send reset email. Please try again.' });
                                                    }
                                                }}
                                            >
                                                Send Link
                                            </Button>
                                        </div>
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5">
                                            <div className="flex items-center gap-4">
                                                <div className="p-2.5 bg-orange-500/10 rounded-xl border border-orange-500/15">
                                                    <LogOut className="h-4 w-4 text-orange-400" aria-hidden="true" />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-bold text-foreground">Sign Out</p>
                                                    <p className="text-xs text-muted-foreground">End your current session</p>
                                                </div>
                                            </div>
                                            <Button
                                                variant="ghost"
                                                className="h-9 px-4 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-300 hover:bg-orange-500/20 text-xs font-bold uppercase tracking-wider transition-all shrink-0"
                                                onClick={handleLogout}
                                            >
                                                Sign Out
                                            </Button>
                                        </div>
                                    </div>
                                </div>

                                {/* Danger Zone */}
                                <div className="rounded-2xl bg-red-950/20 border border-red-500/20 overflow-hidden">
                                    <div className="px-6 py-4 border-b border-red-500/15">
                                        <p className="text-sm font-bold text-red-400">Danger Zone</p>
                                        <p className="text-xs text-red-300/75 mt-0.5">Permanent actions</p>
                                    </div>
                                    <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div>
                                            <p className="text-sm font-bold text-foreground">Delete Account</p>
                                            <p className="text-xs text-muted-foreground mt-0.5">Permanently remove your account and all data. This cannot be undone.</p>
                                        </div>
                                        <Button
                                            variant="ghost"
                                            className="shrink-0 h-9 px-4 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 hover:bg-red-500/25 text-xs font-bold uppercase tracking-wider transition-all"
                                            onClick={() => toast({ variant: 'destructive', title: 'Contact Support', description: 'To delete your account, please contact support.' })}
                                        >
                                            Delete
                                        </Button>
                                    </div>
                                </div>

                            </div>
                        )}
                    </div>
                </div>

            </div>
        </div>
    );
}

// Internal Components adapted from Admin Dashboard for Profile Use

function ActivityHeatmap({ userActivity, userHeatmapMonth }: { userActivity: any; userHeatmapMonth: Date }) {
    const year = userHeatmapMonth.getFullYear();
    const month = userHeatmapMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();

    const days: { date: string; data: any; dateObj: Date }[] = [];
    for (let i = 1; i <= daysInMonth; i++) {
        const d = new Date(year, month, i);
        const dateStr = format(d, 'yyyy-MM-dd');
        days.push({ date: dateStr, data: userActivity?.[dateStr], dateObj: d });
    }

    return (
        <>
            {days.map(({ date, data, dateObj }) => {
                const mapsCreated = data?.mapsCreated || data?.maps || 0;
                const imagesGenerated = data?.imagesGenerated || data?.images || 0;
                const nestedExpansions = data?.nestedExpansions || data?.expansions || data?.nested_expansions || 0;
                const nodesCreated = data?.nodesCreated || data?.map_nodes || 0;
                const studyTimeMinutes = data?.studyTimeMinutes || data?.study_minutes || 0;
                const totalActivity = mapsCreated + imagesGenerated + nestedExpansions + (nodesCreated > 0 ? 1 : 0) + (studyTimeMinutes > 0 ? 1 : 0);
                const intensity = totalActivity === 0 ? 'bg-zinc-800' : totalActivity <= 2 ? 'bg-violet-900/60' : totalActivity <= 4 ? 'bg-violet-700/70' : totalActivity <= 7 ? 'bg-violet-500' : 'bg-violet-400';
                const isToday = format(today, 'yyyy-MM-dd') === date;
                const isFuture = dateObj > today;

                return (
                    <Tooltip key={date}>
                        <TooltipTrigger asChild>
                            <div className={`aspect-square flex items-center justify-center rounded-sm ${intensity} hover:ring-2 hover:ring-violet-400/50 transition-all cursor-default ${isToday ? 'ring-2 ring-white/30' : ''} ${isFuture ? 'opacity-30' : ''}`}>
                                <span className="text-[7px] text-white/70 font-bold">{format(new Date(date), 'd')}</span>
                            </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="bg-zinc-900 border-zinc-700 text-[10px] font-bold p-3 min-w-[180px]">
                            <p className="text-zinc-300 font-black mb-2 border-b border-zinc-700 pb-1">{format(new Date(date), 'EEEE, MMM d')}</p>
                            <div className="space-y-1">
                                <p className="text-blue-400 flex items-center gap-2"><Map className="h-3 w-3" /> {mapsCreated} map{mapsCreated !== 1 ? 's' : ''}</p>
                                <p className="text-purple-400 flex items-center gap-2"><Layers className="h-3 w-3" /> {nestedExpansions} sub-map{nestedExpansions !== 1 ? 's' : ''}</p>
                                <p className="text-pink-400 flex items-center gap-2"><ImageIcon className="h-3 w-3" /> {imagesGenerated} image{imagesGenerated !== 1 ? 's' : ''}</p>
                                {nodesCreated > 0 && <p className="text-amber-400 flex items-center gap-2"><Activity className="h-3 w-3" /> {nodesCreated} node{nodesCreated !== 1 ? 's' : ''}</p>}
                                {studyTimeMinutes > 0 && <p className="text-emerald-400 flex items-center gap-2"><Clock className="h-3 w-3" /> {studyTimeMinutes} min</p>}
                            </div>
                        </TooltipContent>
                    </Tooltip>
                );
            })}
        </>
    );
}

function UserMapAnalytics({ userMaps }: { userMaps: any[] }) {
    const total = userMaps.length || 1;

    const modeCounts = { single: 0, compare: 0, multi: 0 };
    const depthCounts = { low: 0, medium: 0, deep: 0, unspecified: 0 };
    const sourceCounts: Record<string, number> = {
        'text': 0,
        'website': 0,
        'image': 0,
        'youtube': 0,
        'pdf': 0,
        'multi': 0
    };
    const personaCounts: Record<string, number> = {
        Teacher: 0,
        Concise: 0,
        Creative: 0,
        Sage: 0,
    };
    let totalSubMaps = 0;
    const parentMapIds = new Set<string>();
    const publicPrivate = { public: 0, private: 0 };

    userMaps.forEach(m => {
        // Mode
        const isMulti = m.mode === 'multi' || m.sourceFileType === 'multi' || m.sourceType === 'multi' || m.sourceFileContent?.includes('--- SOURCE:');

        if (isMulti) modeCounts.multi++;
        else if (m.mode === 'compare') modeCounts.compare++;
        else modeCounts.single++;

        // Depth
        let resolvedDepth = m.depth;
        if (!resolvedDepth || resolvedDepth === 'auto' || resolvedDepth === 'unspecified') {
            resolvedDepth = (m.nodeCount || 0) > 75 ? 'deep' : (m.nodeCount || 0) > 35 ? 'medium' : 'low';
        }

        if (resolvedDepth === 'low') depthCounts.low++;
        else if (resolvedDepth === 'medium') depthCounts.medium++;
        else if (resolvedDepth === 'deep') depthCounts.deep++;
        else depthCounts.low++; // Fallback to Quick

        // Source Type detection
        let sourceType = m.sourceFileType || m.sourceType;
        const hasMultiMarkers = m.sourceFileContent?.includes('--- SOURCE:');
        if (sourceType === 'multi' || hasMultiMarkers) {
            sourceType = 'multi';
        } else {
            sourceType = sourceType || (m.sourceUrl ? 'website' : m.videoId ? 'youtube' : 'text');
        }
        sourceCounts[sourceType] = (sourceCounts[sourceType] || 0) + 1;

        // Persona normalization
        const rawPersona = m.aiPersona;
        let persona = 'Teacher';
        const normalizedRaw = (rawPersona || '').toLowerCase().trim();
        if (normalizedRaw === 'teacher' || normalizedRaw === 'standard' || normalizedRaw === '' || !rawPersona) {
            persona = 'Teacher';
        } else if (normalizedRaw === 'concise') {
            persona = 'Concise';
        } else if (normalizedRaw === 'creative') {
            persona = 'Creative';
        } else if (normalizedRaw.includes('sage')) {
            persona = 'Sage';
        }
        personaCounts[persona] = (personaCounts[persona] || 0) + 1;

        // Sub-map stats
        if (m.isSubMap) {
            totalSubMaps++;
            if (m.parentMapId) parentMapIds.add(m.parentMapId);
        }

        // Public/Private
        if (m.isPublic) publicPrivate.public++;
        else publicPrivate.private++;
    });

    return (
        <div className="space-y-6">
            {/* Row 1: Mode & Depth */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Maps by Mode */}
                <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900/60 to-zinc-900/40 border border-white/5 p-6">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-violet-500/5 rounded-full blur-3xl" />
                    <div className="relative">
                        <div className="flex items-center gap-2 mb-4">
                            <div className="p-2 bg-violet-500/10 rounded-xl border border-violet-500/20">
                                <Map className="h-4 w-4 text-violet-400" />
                            </div>
                            <p className="text-sm font-bold text-white">Maps by Mode</p>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                            {([
                                { key: 'single', label: 'Single', value: modeCounts.single, color: 'violet' as const, icon: FileText },
                                { key: 'compare', label: 'Compare', value: modeCounts.compare, color: 'indigo' as const, icon: Copy },
                                { key: 'multi', label: 'Multi', value: modeCounts.multi, color: 'blue' as const, icon: Layers },
                            ] as const).map(({ key, label, value, color, icon: Icon }) => {
                                const percentage = Math.round((value / total) * 100);
                                return (
                                    <div key={key} className={`relative p-3 rounded-xl bg-${color}-500/10 border border-${color}-500/20 group hover:scale-105 transition-transform`}>
                                        <div className="flex items-center gap-2 mb-2">
                                            <div className={`p-1.5 rounded-lg bg-${color}-500/10 border border-${color}-500/20`}>
                                                <Icon className={`h-3.5 w-3.5 text-${color}-400`} />
                                            </div>
                                            <span className="text-xs font-medium text-zinc-300">{label}</span>
                                        </div>
                                        <div className="flex items-end justify-between">
                                            <p className="text-xl font-black text-white">{value}</p>
                                            <span className={`px-1.5 py-0.5 rounded-lg bg-${color}-500/10 text-[10px] font-bold text-${color}-400`}>{percentage}%</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Maps by Depth */}
                <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900/60 to-zinc-900/40 border border-white/5 p-6">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/5 rounded-full blur-3xl" />
                    <div className="relative">
                        <div className="flex items-center gap-2 mb-4">
                            <div className="p-2 bg-indigo-500/10 rounded-xl border border-indigo-500/20">
                                <Layers className="h-4 w-4 text-indigo-400" />
                            </div>
                            <p className="text-sm font-bold text-white">Maps by Depth</p>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                            {([
                                { key: 'low', label: 'Quick', value: depthCounts.low, color: 'violet' as const, icon: Zap },
                                { key: 'medium', label: 'Balanced', value: depthCounts.medium, color: 'indigo' as const, icon: Layers },
                                { key: 'deep', label: 'Detailed', value: depthCounts.deep, color: 'blue' as const, icon: Layers },
                            ] as const).map(({ key, label, value, color, icon: Icon }) => {
                                const percentage = Math.round((value / total) * 100);
                                return (
                                    <div key={key} className={`relative p-3 rounded-xl bg-${color}-500/10 border border-${color}-500/20 group hover:scale-105 transition-transform`}>
                                        <div className="flex items-center gap-2 mb-2">
                                            <div className={`p-1.5 rounded-lg bg-${color}-500/10 border border-${color}-500/20`}>
                                                <Icon className={`h-3.5 w-3.5 text-${color}-400`} />
                                            </div>
                                            <span className="text-[9px] font-medium text-zinc-300 truncate">{label}</span>
                                        </div>
                                        <div className="flex items-end justify-between">
                                            <p className="text-lg font-black text-white">{value}</p>
                                            <span className={`px-1.5 py-0.5 rounded-lg bg-${color}-500/10 text-[8px] font-bold text-${color}-400`}>{percentage}%</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </div>

            {/* Row 2: Source Types */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900/60 to-zinc-900/40 border border-white/5 p-6">
                <div className="absolute top-0 left-0 w-32 h-32 bg-blue-500/5 rounded-full blur-3xl" />
                <div className="relative">
                    <div className="flex items-center gap-2 mb-6">
                        <div className="p-2 bg-blue-500/10 rounded-xl border border-blue-500/20">
                            <Globe className="h-4 w-4 text-blue-400" />
                        </div>
                        <div>
                            <p className="text-sm font-bold text-white">Maps by Source Type</p>
                            <p className="text-[9px] text-zinc-500 font-medium font-bold uppercase tracking-widest">Content source breakdown</p>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                        {[
                            { type: 'text', icon: FileText, color: 'blue' as const, label: 'Text' },
                            { type: 'pdf', icon: FileText, color: 'red' as const, label: 'PDF' },
                            { type: 'website', icon: Globe, color: 'emerald' as const, label: 'Website' },
                            { type: 'image', icon: ImageIcon, color: 'pink' as const, label: 'Image' },
                            { type: 'youtube', icon: Video, color: 'violet' as const, label: 'YouTube' },
                            { type: 'multi', icon: Library, color: 'orange' as const, label: 'Multi' }
                        ].map(({ type, icon: Icon, color, label }) => {
                            const count = sourceCounts[type] || 0;
                            const percentage = Math.round((count / total) * 100);
                            return (
                                <div key={type} className={`relative p-3 rounded-xl bg-${color}-500/10 border border-${color}-500/20 group hover:scale-105 transition-transform ${count === 0 ? 'opacity-40' : ''}`}>
                                    <div className="flex items-center gap-2 mb-2">
                                        <Icon className={`h-3.5 w-3.5 text-${color}-400`} />
                                        <span className="text-[10px] font-medium text-zinc-300">{label}</span>
                                    </div>
                                    <div className="flex items-end justify-between">
                                        <p className="text-xl font-black text-white">{count}</p>
                                        <span className={`px-1.5 py-0.5 rounded-lg bg-${color}-500/10 text-[9px] font-bold text-${color}-400`}>{percentage}%</span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Row 3: Sub-Maps & Public vs Private */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Sub-Maps Stats */}
                <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900/60 to-zinc-900/40 border border-white/5 p-6">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-green-500/5 rounded-full blur-3xl" />
                    <div className="relative">
                        <div className="flex items-center gap-2 mb-4">
                            <div className="p-2 bg-green-500/10 rounded-xl border border-green-500/20">
                                <Layers className="h-4 w-4 text-green-400" />
                            </div>
                            <p className="text-sm font-bold text-white">Sub-Maps Statistics</p>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                            {[
                                { label: 'Sub-Maps', value: totalSubMaps, color: 'violet' as const, icon: Layers },
                                { label: 'Parents', value: parentMapIds.size, color: 'indigo' as const, icon: Map },
                                { label: 'Avg/Parent', value: parentMapIds.size > 0 ? (totalSubMaps / parentMapIds.size).toFixed(1) : '0', color: 'blue' as const, icon: Activity },
                            ].map(({ label, value, color, icon: Icon }) => (
                                <div key={label} className={`relative p-3 rounded-xl bg-${color}-500/10 border border-${color}-500/20 transition-transform`}>
                                    <div className="flex items-center gap-2 mb-2">
                                        <Icon className={`h-3.5 w-3.5 text-${color}-400`} />
                                        <span className="text-[10px] font-medium text-zinc-300">{label}</span>
                                    </div>
                                    <p className="text-xl font-black text-white">{value}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Public vs Private */}
                <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900/60 to-zinc-900/40 border border-white/5 p-6">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-yellow-500/5 rounded-full blur-3xl" />
                    <div className="relative">
                        <div className="flex items-center gap-2 mb-4">
                            <div className="p-2 bg-yellow-500/10 rounded-xl border border-yellow-500/20">
                                <Globe className="h-4 w-4 text-yellow-400" />
                            </div>
                            <p className="text-sm font-bold text-white">Public vs Private</p>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                            {[
                                { label: 'Public', value: publicPrivate.public, color: 'emerald' as const, icon: Globe },
                                { label: 'Private', value: publicPrivate.private, color: 'yellow' as const, icon: Lock },
                                { label: 'Public Rate', value: total > 0 ? Math.round((publicPrivate.public / total) * 100) : 0, color: 'orange' as const, icon: Activity, isPercent: true },
                            ].map(({ label, value, color, icon: Icon, isPercent }) => (
                                <div key={label} className={`relative p-3 rounded-xl bg-${color}-500/10 border border-${color}-500/20 transition-transform`}>
                                    <div className="flex items-center gap-2 mb-2">
                                        <Icon className={`h-3.5 w-3.5 text-${color}-400`} />
                                        <span className="text-[10px] font-medium text-zinc-300">{label}</span>
                                    </div>
                                    <p className="text-xl font-black text-white">{isPercent ? `${value}%` : value}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Row 4: Persona */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900/60 to-zinc-900/40 border border-white/5 p-6">
                <div className="absolute top-0 right-0 w-40 h-40 bg-violet-500/5 rounded-full blur-3xl" />
                <div className="relative">
                    <div className="flex items-center gap-2 mb-4">
                        <div className="p-2 bg-violet-500/10 rounded-xl border border-violet-500/20">
                            <Brain className="h-4 w-4 text-violet-400" />
                        </div>
                        <p className="text-sm font-bold text-white">Maps by Persona</p>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {([
                            { key: 'Teacher', label: 'Teacher', color: 'violet' as const, icon: BookOpen },
                            { key: 'Concise', label: 'Concise', color: 'indigo' as const, icon: Zap },
                            { key: 'Creative', label: 'Creative', color: 'blue' as const, icon: Wand2 },
                            { key: 'Sage', label: 'Cognitive Sage', color: 'emerald' as const, icon: Brain },
                        ] as const).map(({ key, label, color, icon: Icon }) => {
                            const count = personaCounts[key] || 0;
                            const percentage = Math.round((count / total) * 100);
                            return (
                                <div key={key} className={`rounded-xl bg-${color}-500/5 border border-${color}-500/15 p-4 transition-all hover:bg-${color}-500/10`}>
                                    <div className="flex items-center gap-2 mb-2">
                                        <div className={`p-1.5 bg-${color}-500/10 rounded-lg`}>
                                            <Icon className={`h-3.5 w-3.5 text-${color}-400`} />
                                        </div>
                                        <span className="text-[8px] font-bold uppercase tracking-wider text-${color}-400/70">{label}</span>
                                    </div>
                                    <div className="flex items-end justify-between">
                                        <p className="text-2xl font-black text-white tracking-tight">{count}</p>
                                        <span className={`px-1.5 py-0.5 rounded-lg bg-${color}-500/10 text-[9px] font-bold text-${color}-400`}>{percentage}%</span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
}

// ── Source Viewer Dialog Component ──
function SourceViewerDialog({ map: m, onClose }: { map: any; onClose: () => void }) {
    const st = m.sourceFileType || m.sourceType;
    const isYoutube = st === 'youtube' || !!m.videoId;
    const isPdf = st === 'pdf';
    const isImage = st === 'image';
    const isWebsite = st === 'website' || (!!m.sourceUrl && !isYoutube);
    const isMulti = st === 'multi';
    const youtubeId = m.videoId || (m.sourceUrl ? m.sourceUrl.match(/(?:v=|youtu\.be\/)([^&?/]+)/)?.[1] : null);

    const baseSources = React.useMemo(() => {
        let sources: Array<{ type: string; url?: string; label: string; extract?: string }> = [];
        
        if (isMulti && m.sourceFileContent && m.sourceFileContent.includes('--- SOURCE: ')) {
            const parts = m.sourceFileContent.split('--- SOURCE: ').filter(Boolean);
            sources = parts.map((part: string) => {
                const newLineIdx = part.indexOf('\n');
                let label = 'Document';
                let extract = part.trim();
                
                if (newLineIdx !== -1) {
                    label = part.substring(0, newLineIdx).replace(' ---', '').trim();
                    extract = part.substring(newLineIdx + 1).trim();
                } else {
                    label = part.replace(' ---', '').trim();
                }
                
                let type = 'text';
                const lower = label.toLowerCase();
                if (lower.endsWith('.pdf')) type = 'pdf';
                else if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) type = 'image';
                else if (lower.includes('youtube') || lower.includes('youtu.be')) type = 'youtube';
                else if (lower.startsWith('http')) type = 'website';
                
                return { type, label, extract };
            });
        } else {
            sources = isYoutube ? [{ type: 'youtube', url: m.sourceUrl, label: 'YouTube Video', extract: youtubeId }]
                : isPdf ? [{ type: 'pdf', url: m.sourceUrl, label: m.topic || 'PDF Document' }]
                : isImage ? [{ type: 'image', url: m.sourceUrl, label: m.topic || 'Source Image' }]
                : isWebsite ? [{ type: 'website', url: m.sourceUrl, label: m.sourceUrl || 'Website' }]
                : isMulti ? [{ type: 'text', label: 'Multi-Source Extract', extract: m.sourceFileContent }]
                : m.sourceFileContent ? [{ type: 'text', label: 'Source Text', extract: m.sourceFileContent }]
                : [];
        }
        return sources;
    }, [isMulti, m.sourceFileContent, m.topic, isYoutube, m.sourceUrl, youtubeId, isPdf, isImage, isWebsite]);

    const searchSources = React.useMemo(() => 
        m.searchSources?.map((s: any) => ({ type: 'website', url: s.url, label: s.title || s.url })) || []
    , [m.searchSources]);

    const sources = React.useMemo(() => [...baseSources, ...searchSources], [baseSources, searchSources]);
    const [activeSource, setActiveSource] = React.useState(sources[0] || null);

    return (
        <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
            onClick={onClose}
        >
            <div
                className="relative bg-zinc-950 border border-white/10 rounded-3xl w-full max-w-6xl h-[90vh] flex flex-col shadow-2xl overflow-hidden"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-8 py-5 border-b border-white/5 shrink-0">
                    <div className="flex items-center gap-4">
                        <div className="p-2.5 bg-violet-500/10 rounded-xl border border-violet-500/20">
                            <FileText className="h-5 w-5 text-violet-400" />
                        </div>
                        <div>
                            <h2 className="text-lg font-black text-white tracking-tight">Source Document</h2>
                            <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">{m.shortTitle || m.topic || 'Original Input Material'}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close source viewer"
                        className="p-2.5 rounded-xl hover:bg-white/5 text-muted-foreground hover:text-foreground transition-colors"
                    >
                        <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                </div>

                {sources.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 p-8">
                        <FileText className="h-12 w-12 text-zinc-700" />
                        <p className="text-zinc-500 font-black uppercase tracking-widest text-sm">No source data available</p>
                        <p className="text-zinc-600 text-xs">This map may have been generated from text input without a stored source URL.</p>
                    </div>
                ) : sources.length === 1 ? (
                    /* Single source – full preview */
                    <div className="flex-1 overflow-hidden flex flex-col">
                        {sources[0].type === 'youtube' && sources[0].extract ? (
                            <iframe
                                src={`https://www.youtube.com/embed/${sources[0].extract}`}
                                className="flex-1 w-full border-none"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                                title="YouTube Source"
                            />
                        ) : sources[0].type === 'image' && sources[0].url ? (
                            <div className="flex-1 flex items-center justify-center bg-black/20 p-8">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={sources[0].url} alt="Source" className="max-w-full max-h-full object-contain rounded-2xl shadow-2xl" />
                            </div>
                        ) : sources[0].type === 'website' && sources[0].url ? (
                            <div className="flex-1 flex flex-col">
                                <div className="px-8 py-3 bg-white/3 border-b border-white/5 flex items-center gap-3">
                                    <Globe className="h-4 w-4 text-blue-400 shrink-0" />
                                    <span className="text-xs text-zinc-400 font-mono truncate">{sources[0].url}</span>
                                    <a href={sources[0].url} target="_blank" rel="noopener noreferrer" className="ml-auto shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[10px] font-black text-blue-400 hover:bg-blue-500/20 transition-all">
                                        Open Original <ExternalLink className="h-3 w-3" />
                                    </a>
                                </div>
                                <iframe src={sources[0].url} className="flex-1 w-full border-none bg-white" title="Website Source" sandbox="allow-scripts allow-same-origin" />
                            </div>
                        ) : sources[0].type === 'text' && sources[0].extract ? (
                            <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
                                <div className="prose prose-invert max-w-none">
                                    <p className="text-[11px] text-zinc-400 font-black uppercase tracking-widest mb-4 border-b border-white/5 pb-3">Extracted Text</p>
                                    <pre className="text-sm text-zinc-300 whitespace-pre-wrap font-sans leading-relaxed">{sources[0].extract}</pre>
                                </div>
                            </div>
                        ) : (
                            <div className="flex-1 flex items-center justify-center">
                                <p className="text-zinc-500 text-sm">Preview not available</p>
                            </div>
                        )}
                    </div>
                ) : (
                    /* Multi-source – cards + preview panel */
                    <div className="flex-1 flex overflow-hidden">
                        {/* Source card list */}
                        <div className="w-72 shrink-0 border-r border-white/5 overflow-y-auto p-4 space-y-2 custom-scrollbar">
                            <p className="text-[9px] font-black uppercase tracking-widest text-zinc-500 px-2 mb-3">{sources.length} Sources</p>
                            {sources.map((src, i) => {
                                const isActive = activeSource === src;
                                const srcIcon = src.type === 'youtube' ? '🎥' : src.type === 'pdf' ? '📄' : src.type === 'image' ? '🖼️' : src.type === 'website' ? '🌐' : '📝';
                                const srcColor = src.type === 'youtube' ? 'border-red-500/30 bg-red-500/5' : src.type === 'pdf' ? 'border-orange-500/30 bg-orange-500/5' : src.type === 'image' ? 'border-pink-500/30 bg-pink-500/5' : src.type === 'website' ? 'border-blue-500/30 bg-blue-500/5' : 'border-zinc-700 bg-zinc-800/30';
                                return (
                                    <button
                                        key={i}
                                        onClick={() => setActiveSource(src)}
                                        className={`w-full text-left p-3 rounded-2xl border transition-all ${isActive ? 'bg-violet-500/10 border-violet-500/30' : srcColor + ' hover:bg-white/5'}`}
                                    >
                                        <div className="flex items-start gap-2.5">
                                            <span className="text-base mt-0.5">{srcIcon}</span>
                                            <div className="min-w-0">
                                                <p className="text-[10px] font-black text-white truncate">{src.label}</p>
                                                {src.url && <p className="text-[9px] text-zinc-500 truncate font-mono mt-0.5">{src.url}</p>}
                                                <span className={`inline-block mt-1.5 text-[8px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-md ${
                                                    src.type === 'youtube' ? 'bg-red-500/10 text-red-400' : src.type === 'pdf' ? 'bg-orange-500/10 text-orange-400' : src.type === 'image' ? 'bg-pink-500/10 text-pink-400' : src.type === 'website' ? 'bg-blue-500/10 text-blue-400' : 'bg-zinc-500/10 text-zinc-400'
                                                }`}>{src.type}</span>
                                            </div>
                                            {src.url && <a href={src.url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="ml-auto shrink-0 p-1 rounded-lg hover:bg-white/10 text-zinc-500 hover:text-white transition-all mt-0.5">
                                                <ExternalLink className="h-3 w-3" />
                                            </a>}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                        {/* Preview panel */}
                        <div className="flex-1 overflow-hidden flex flex-col">
                            {activeSource?.type === 'website' && activeSource.url ? (
                                <>
                                    <div className="px-6 py-3 bg-white/3 border-b border-white/5 flex items-center gap-3 shrink-0">
                                        <Globe className="h-4 w-4 text-blue-400 shrink-0" />
                                        <span className="text-xs text-zinc-400 font-mono truncate">{activeSource.url}</span>
                                        <a href={activeSource.url} target="_blank" rel="noopener noreferrer" className="ml-auto shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[10px] font-black text-blue-400 hover:bg-blue-500/20 transition-all">
                                            Open <ExternalLink className="h-3 w-3" />
                                        </a>
                                    </div>
                                    <iframe src={activeSource.url} className="flex-1 w-full border-none bg-white" title="Source Website" sandbox="allow-scripts allow-same-origin" />
                                </>
                            ) : activeSource?.type === 'youtube' && activeSource?.extract ? (
                                <iframe src={`https://www.youtube.com/embed/${activeSource.extract}`} className="flex-1 w-full border-none" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen title="YouTube" />
                            ) : activeSource?.type === 'image' && activeSource?.url ? (
                                <div className="flex-1 flex items-center justify-center bg-black/20 p-8">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={activeSource.url} alt="Source" className="max-w-full max-h-full object-contain rounded-2xl shadow-2xl" />
                                </div>
                            ) : activeSource?.extract ? (
                                <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
                                    <pre className="text-sm text-zinc-300 whitespace-pre-wrap font-sans leading-relaxed">{activeSource.extract}</pre>
                                </div>
                            ) : (
                                <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8">
                                    <Globe className="h-10 w-10 text-zinc-700" />
                                    <p className="text-zinc-500 text-sm font-black uppercase tracking-widest">Select a source to preview</p>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <FAQSection
                title="Profile FAQ"
                subtitle="Manage your account, track your progress, and configure AI settings."
                items={PROFILE_FAQS}
                showSearch={true}
            />
        </div>
    );
}

export default function ProfilePage() {
    return (
        <Suspense fallback={<ProfileLoading />}>
            <ProfileContent />
        </Suspense>
    );
}

