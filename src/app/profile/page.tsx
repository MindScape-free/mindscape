'use client';

import { Suspense, useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import ProfileLoading from './loading';
import type { ProfileIndexRow } from '@/lib/profile-map-index';
import { useRouter, useSearchParams } from 'next/navigation';
import { mapUserProfileRow } from '@/lib/map-mappers';
import { CANVAS_VIEW_OPTIONS, MAP_DEPTH_OPTIONS, normalizeCanvasView, normalizeMapDepth, readMapPreferences, saveAccountProfilePreferences } from '@/lib/map-preferences';
import { useAuth } from '@/lib/auth-context';
import { getSupabaseClient } from '@/lib/supabase-db';
import { Card } from '@/components/ui/card';
import { ACCOUNT_EXIT_REASONS } from '@/lib/account-deletion';
import { deleteOwnAccountAction } from '@/app/actions/account-deletion';
import { Badge } from '@/components/ui/badge';
import { CanvasActionIcon } from '@/components/mind-map/canvas-action-icons';
import { loadProfileMapPage } from '@/lib/profile-map-index';
import { loadProfileAnalytics, loadRecordedMapCreations, profileDepthLabel, profileStoredModeLabel, profilePersonaLabel, profileSourceLabel } from '@/lib/profile-analytics';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AgentIcon } from '@/components/agents/agent-icon';
import type { PublicAgentOption } from '@/components/agents/CategoryAgentPicker';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import {
    Loader2, Map, Brain, BrainCircuit, LogOut, Settings, Globe, Wand2,
    Edit2, Check, X, Lock, ChevronRight, Sparkles, Copy, Key, RefreshCw, Activity,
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
    checkPollenBalanceAction,
} from '@/app/actions';
import { CompactModelSelector } from '@/components/model-selector';
import { Eye, EyeOff } from 'lucide-react';
import { getUserImageSettings, saveUserApiKey, deleteUserApiKey, saveUserOpenRouterKey, deleteUserOpenRouterKey, saveUserNvidiaKey, deleteUserNvidiaKey, saveUserFreeLlmApiConfig, deleteUserFreeLlmApiConfig, saveUserProvider, saveUserTextModel } from '@/lib/supabase-db';
import { useAIConfig } from '@/contexts/ai-config-context';
import { PollinationsKeySetup } from '@/components/pollinations-key-setup';
import { AIProvider } from '@/ai/client-dispatcher';
import { normalizeProfileTab, normalizeProfileBaseUrl, DEFAULT_FREE_LLM_BASE_URL, profileSourceLink, saveProfileDisplayName } from '@/lib/profile-settings';

const AI_LAB_PROVIDERS: Record<AIProvider, { name: string; icon: typeof Map; details: string; keyLink?: string }> = {
    freellmapi: { name: 'FreeLLMAPI', icon: Zap, details: 'Use a personal endpoint and key, or the shared server connection when available. The connection test checks the shared setup only.' },
    nvidia: { name: 'NVIDIA NIM', icon: Brain, details: 'Add a personal key to use your NVIDIA account. Available models and limits depend on that account.', keyLink: 'https://build.nvidia.com/settings/api-keys' },
    openrouter: { name: 'OpenRouter', icon: BrainCircuit, details: 'Use a personal OpenRouter key or the shared setup when available. Model access and limits depend on the provider.', keyLink: 'https://openrouter.ai/keys' },
    pollinations: { name: 'Pollinations', icon: Sparkles, details: 'Create or verify a personal Pollinations key. A saved key lets MindScape check your Pollen balance.' },
};

type AiLabKey = {
    value: string; visible: boolean; saved: boolean; placeholder: string;
    onChange: (value: string) => void; onToggle: () => void;
    onSave: () => void; onDisconnect: () => void; saveLabel?: string;
};

function AiLabKeyField({ value, visible, saved, placeholder, onChange, onToggle, onSave, onDisconnect, saveLabel = 'Save', disabled, busy }: AiLabKey & { disabled: boolean; busy: boolean }) {
    return (
        <div className="space-y-2">
            <Label htmlFor="ai-lab-key">Personal API key</Label>
            <div className="relative">
                <Input id="ai-lab-key" type={visible ? 'text' : 'password'} value={value} disabled={disabled}
                    autoComplete="off" spellCheck={false} placeholder={placeholder}
                    onChange={event => onChange(event.target.value)} className="h-11 bg-background pr-12 font-mono" />
                <Button type="button" variant="ghost" size="icon" disabled={disabled || !value} onClick={onToggle}
                    aria-label={visible ? 'Hide API key' : 'Show API key'}
                    className="absolute right-1 top-1 size-9 text-muted-foreground">
                    {visible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button type="button" size="sm" disabled={disabled || !value.trim()} onClick={onSave}>
                    {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                    {saveLabel}
                </Button>
                {saved && <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={onDisconnect}
                    className="text-destructive hover:text-destructive">
                    Remove key
                </Button>}
            </div>
        </div>
    );
}


interface UserProfile {
    uid?: string;
    createdAt?: string;
    displayName: string;
    email: string;
    photoURL?: string;
    preferences: {
        preferredLanguage: string;
        defaultAIPersona: string;
        defaultDepth?: string;
        defaultExplanationMode?: string;
        autoGenerateImages?: boolean;
        deepExpansionMode?: boolean;
        defaultMapView?: string;
        autoSaveFrequency?: number;
        defaultMapAgentId?: string;
        defaultMapAgentName?: string;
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
    const { user, isUserLoading, signOut, resetPassword: authResetPassword } = useAuth();
    const accountId = user?.id;
    const accountName = user?.displayName;
    const accountEmail = user?.email;
    const accountAvatar = user?.photoURL;
    const supabase = getSupabaseClient();
    const { config, pollenBalance, refreshBalance, updateConfig } = useAIConfig();
    const { toast } = useToast();
    const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
    const [profileAttempt, setProfileAttempt] = useState(0);
    const [profileErrorMessage, setProfileErrorMessage] = useState('');
    const [isSendingReset, setIsSendingReset] = useState(false);
    const [isSigningOut, setIsSigningOut] = useState(false);
    const [setupDismissed, setSetupDismissed] = useState(false);
    const [labError, setLabError] = useState(false);

    const [mapPage, setMapPage] = useState(0);
    const [mapRead, setMapRead] = useState<Awaited<ReturnType<typeof loadProfileMapPage>> | null>(null);
    const [mapsError, setMapsError] = useState(false);
    const [analytics, setAnalytics] = useState<Awaited<ReturnType<typeof loadProfileAnalytics>> | null>(null);
    const [analyticsError, setAnalyticsError] = useState(false);
    const [creationCount, setCreationCount] = useState<number | null>(null);

    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [isEditing, setIsEditing] = useState(false);
    const [editName, setEditName] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const searchParams = useSearchParams();
    const activeTab = normalizeProfileTab(searchParams.get('tab'));
    const setActiveTab = (tab: typeof activeTab) => {
        setShowApiKey(false); setShowOpenRouterKey(false); setShowNvidiaKey(false); setShowFreellmapiKey(false);
        const params = new URLSearchParams(searchParams.toString());
        params.delete('token');
        if (tab === 'overview') params.delete('tab');
        else params.set('tab', tab);
        const query = params.toString();
        router.replace(query ? '/profile?' + query : '/profile', { scroll: false });
    };
    const isSetupMode = searchParams.get('setup') === 'true';
    const [showApiKey, setShowApiKey] = useState(false);
    const [preferredTextModel, setPreferredTextModel] = useState('');
    const [isSavingKey, setIsSavingKey] = useState(false);
    const [apiKeyInput, setApiKeyInput] = useState('');
    const [openRouterKeyInput, setOpenRouterKeyInput] = useState('');
    const [showOpenRouterKey, setShowOpenRouterKey] = useState(false);
    const [nvidiaKeyInput, setNvidiaKeyInput] = useState('');
    const [showNvidiaKey, setShowNvidiaKey] = useState(false);
    const [freellmapiKeyInput, setFreellmapiKeyInput] = useState('');
    const [freellmapiBaseUrlInput, setFreellmapiBaseUrlInput] = useState(DEFAULT_FREE_LLM_BASE_URL);
    const [showFreellmapiKey, setShowFreellmapiKey] = useState(false);
    const [isTestingFreellmapi, setIsTestingFreellmapi] = useState(false);
    const [userHeatmapMonth, setUserHeatmapMonth] = useState<Date>(new Date());
    const [selectedSourceMap, setSelectedSourceMap] = useState<ProfileIndexRow | null>(null);
    useEffect(() => {
        const refreshConnection = () => setProfileAttempt(attempt => attempt + 1);
        window.addEventListener('mindscape:pollinations-connected', refreshConnection);
        return () => window.removeEventListener('mindscape:pollinations-connected', refreshConnection);
    }, []);

    // Load profile data
    useEffect(() => {
        if (!accountId) {
            return;
        }
        let active = true;

        const setupListeners = async () => {
            try {
                // Fetch unified user profile from user_profiles (single source of truth)
                const { data: profileData, error: profileError } = await supabase
                    .from('user_profiles')
                    .select('*')
                    .eq('user_id', accountId)
                    .maybeSingle();

                if (!active) return;

                if (profileError) throw profileError;
                setProfileErrorMessage('');
                setSelectedSourceMap(null);
                setLabError(false);

                if (profileData) {
                    const mappedData = mapUserProfileRow(profileData) as Record<string, unknown>;
                    setProfile({ ...mappedData, apiSettings: undefined, photoURL: mappedData.photoURL || accountAvatar, email: accountEmail || mappedData.email, preferences: { ...(mappedData.preferences as UserProfile['preferences']), ...readMapPreferences(profileData.preferences) } } as UserProfile);
                    setEditName(mappedData.displayName as string);
                } else {
                    const defaultData: UserProfile = {
                        displayName: accountName || 'Explorer',
                        email: accountEmail || '',
                        photoURL: accountAvatar || undefined,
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

                await getUserImageSettings(supabase, accountId, true).then(settings => {
                    if (!active) return;
                    if (!settings) {
                        setProfile(previous => previous ? { ...previous, apiSettings: undefined } : previous);
                        setApiKeyInput(''); setOpenRouterKeyInput(''); setNvidiaKeyInput(''); setFreellmapiKeyInput('');
                        setFreellmapiBaseUrlInput(DEFAULT_FREE_LLM_BASE_URL);
                        setPreferredTextModel('');
                        return;
                    }
                    setApiKeyInput(settings.pollinationsApiKey || '');
                    setOpenRouterKeyInput(settings.openrouterApiKey || '');
                    setNvidiaKeyInput(settings.nvidiaApiKey || '');
                    setFreellmapiKeyInput(settings.freellmapiApiKey || '');
                    setFreellmapiBaseUrlInput(settings.freellmapiBaseUrl || DEFAULT_FREE_LLM_BASE_URL);

                    setPreferredTextModel(settings.textModel || '');

                    setProfile(prev => {
                        if (!prev) return null;
                        return {
                            ...prev,
                            apiSettings: {
                                imageProvider: 'pollinations',
                                pollinationsApiKey: settings.pollinationsApiKey || '',
                                openrouterApiKey: settings.openrouterApiKey || '',
                                nvidiaApiKey: settings.nvidiaApiKey || '',
                                freellmapiApiKey: settings.freellmapiApiKey || '',
                                freellmapiBaseUrl: settings.freellmapiBaseUrl || DEFAULT_FREE_LLM_BASE_URL,
                                textModel: settings.textModel || 'openai',
                            }
                        };
                    });
                }).catch(() => { if (active) setLabError(true); });

            } catch {
                if (active) {
                    setProfile(null);
                    setProfileErrorMessage('Your profile could not be loaded. Try again.');
                }
            } finally {
                if (active) setLoadedUserId(accountId);
            }
        };

        setupListeners();
        return () => { active = false; };
    }, [accountId, accountName, accountEmail, accountAvatar, supabase, profileAttempt]);

    const [mindmapAgents, setMindmapAgents] = useState<PublicAgentOption[]>([]);
    const [mindmapAgentsStatus, setMindmapAgentsStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
    useEffect(() => {
        const controller = new AbortController();
        fetch('/api/agents?category=mindmap', { signal: controller.signal })
            .then(async response => {
                if (!response.ok) throw new Error('Could not load personas');
                const data = await response.json();
                if (!Array.isArray(data.agents)) throw new Error('Invalid persona list');
                if (!controller.signal.aborted) {
                    setMindmapAgents(data.agents.filter((agent: PublicAgentOption) =>
                        (agent?.category === 'mindmap' || agent?.categories?.includes('mindmap')) && agent.id && agent.name
                    ));
                    setMindmapAgentsStatus('ready');
                }
            })
            .catch(() => {
                if (!controller.signal.aborted) setMindmapAgentsStatus('unavailable');
            });
        return () => controller.abort();
    }, []);

    const [savingPreference, setSavingPreference] = useState(false);
    const savingPreferenceRef = useRef(false);
    const savePreferences = async (
        updates: Partial<Record<'preferredLanguage' | 'defaultAIPersona' | 'defaultMapView' | 'defaultDepth' | 'defaultMapAgentId' | 'defaultMapAgentName', string | null>>
    ) => {
        if (!user || savingPreferenceRef.current) return;
        savingPreferenceRef.current = true;
        setSavingPreference(true);
        try {
            const mapPreferences = await saveAccountProfilePreferences(supabase, user.id, updates);
            setProfile(prev => {
                if (!prev) return prev;
                const nextPrefs: UserProfile['preferences'] = {
                    ...prev.preferences,
                    ...mapPreferences,
                    defaultMapAgentId: mapPreferences.defaultMapAgentId,
                    defaultMapAgentName: mapPreferences.defaultMapAgentName,
                };
                return { ...prev, preferences: nextPrefs };
            });
            try {
                // Legacy consumers of users.preferences still read these options.
                const { data: legacy, error } = await supabase.from('users').select('preferences').eq('id', user.id).maybeSingle();
                if (error || !legacy) throw error || new Error('Account settings unavailable');
                const merged: Record<string, unknown> = {
                    ...legacy.preferences,
                    ...mapPreferences,
                    preferred_language: mapPreferences.preferredLanguage,
                    default_ai_persona: mapPreferences.defaultAIPersona,
                    default_map_view: mapPreferences.defaultMapView,
                    default_depth: mapPreferences.defaultDepth,
                };
                if (mapPreferences.defaultMapAgentId) {
                    merged.default_map_agent_id = mapPreferences.defaultMapAgentId;
                    merged.defaultMapAgentId = mapPreferences.defaultMapAgentId;
                } else {
                    delete merged.default_map_agent_id;
                    delete merged.defaultMapAgentId;
                }
                if (mapPreferences.defaultMapAgentName) {
                    merged.default_map_agent_name = mapPreferences.defaultMapAgentName;
                    merged.defaultMapAgentName = mapPreferences.defaultMapAgentName;
                } else {
                    delete merged.default_map_agent_name;
                    delete merged.defaultMapAgentName;
                }
                const { error: mirrorError, data } = await supabase.from('users').update({
                    preferences: merged,
                }).eq('id', user.id).select('id').maybeSingle();
                if (mirrorError || !data) throw mirrorError || new Error('Account settings not synchronized');
                toast({ title: 'Preference saved' });
            } catch {
                toast({ variant: 'destructive', title: 'Preference saved, but account sync failed', description: 'You can try saving again.' });
            }
        } catch {
            toast({ variant: 'destructive', title: 'Could not save preference', description: 'Your previous preference is still selected. Try again.' });
        } finally {
            savingPreferenceRef.current = false;
            setSavingPreference(false);
        }
    };
    const savePreference = (key: 'preferredLanguage' | 'defaultAIPersona' | 'defaultMapView' | 'defaultDepth', value: string) =>
        savePreferences({ [key]: value });



    const saveDisplayName = async () => {
        if (!user || !editName.trim() || isSaving) return;
        setIsSaving(true);
        try {
            const name = await saveProfileDisplayName(supabase, user.id, editName);
            setIsEditing(false);
            setEditName(name);
            setProfile(prev => prev ? { ...prev, displayName: name } : prev);
            toast({ title: 'Saved', description: 'Your name has been updated.' });
            if (isSetupMode) { setSetupDismissed(true); router.replace('/profile'); }
        } catch {
            toast({ variant: 'destructive', title: 'Could not save name', description: 'Try again before leaving this page.' });
        } finally {
            setIsSaving(false);
        }
    };

    // Auto-fetch balance when profile loads with an existing key
    useEffect(() => {
        const key = profile?.apiSettings?.pollinationsApiKey;
        if (key && user?.id) {
            refreshBalance().catch(() => {});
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
            await saveUserApiKey(supabase, user.id, apiKeyInput.trim());
            
            // 3. Update global balance state immediately
            updateConfig({ pollinationsApiKey: apiKeyInput.trim() });
            await refreshBalance(apiKeyInput.trim(), true);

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
                description: 'API key disconnected. A shared key may still be available.'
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
        let cleanBaseUrl: string;
        try { cleanBaseUrl = normalizeProfileBaseUrl(freellmapiBaseUrlInput); }
        catch { toast({ variant: 'destructive', title: 'Invalid API base URL', description: 'Enter an HTTPS URL or a supported local FreeLLMAPI address.' }); return; }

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
                description: 'FreeLLMAPI settings saved. Your connection has not been tested.'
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
            setFreellmapiBaseUrlInput(DEFAULT_FREE_LLM_BASE_URL);
            updateConfig({ freellmapiApiKey: '', freellmapiBaseUrl: DEFAULT_FREE_LLM_BASE_URL });

            setProfile(prev => {
                if (!prev) return null;
                return {
                    ...prev,
                    apiSettings: {
                        ...prev.apiSettings,
                        freellmapiApiKey: '',
                        freellmapiBaseUrl: undefined,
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
                    title: 'Shared FreeLLMAPI connection available',
                    description: `${data.availableModels ?? 0} models ready (${data.latencyMs}ms).`,
                });
            } else {
                toast({
                    variant: 'destructive',
                    title: 'Shared FreeLLMAPI connection unavailable',
                    description: data.error || 'The server-configured connection could not be reached.',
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
        if (!user || isSavingKey) return;
        setIsSavingKey(true);
        try {
            await saveUserTextModel(supabase, user.id, modelId);
            setPreferredTextModel(modelId);
            updateConfig({ textModel: modelId });
            toast({ title: 'Intelligence Preference Saved', description: `Core AI model set to ${modelId}` });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSavingKey(false);
        }
    };

    const handleProviderChange = async (provider: AIProvider) => {
        if (!user || isSavingKey || provider === config.provider) return;
        setIsSavingKey(true);
        try {
            await saveUserProvider(supabase, user.id, provider);
            setShowApiKey(false); setShowOpenRouterKey(false); setShowNvidiaKey(false); setShowFreellmapiKey(false);
            updateConfig({ provider }, false);
        } catch {
            toast({ variant: 'destructive', title: 'Could not save provider', description: 'Your previous provider is still selected.' });
        } finally {
            setIsSavingKey(false);
        }
    };

    const handlePasswordReset = async () => {
        if (!user?.email || isSendingReset) return;
        setIsSendingReset(true);
        try {
            const { error } = await authResetPassword(user.email);
            if (error) throw error;
            toast({ title: 'Reset Email Sent', description: 'Check your inbox for the password reset link.' });
        } catch {
            toast({ variant: 'destructive', title: 'Could not send reset email', description: 'Please try again.' });
        } finally {
            setIsSendingReset(false);
        }
    };

    const handleLogout = async () => {
        if (isSigningOut) return;
        setIsSigningOut(true);
        try {
            await signOut('local');
            router.push('/');
        } catch (error) {
            console.error("Logout error:", error);
            toast({ variant: 'destructive', title: 'Error', description: 'Failed to sign out' });
        } finally {
            setIsSigningOut(false);
        }
    };

    const copyAccountId = async () => {
        if (!user) return;
        try {
            await navigator.clipboard.writeText(user.id);
            toast({ title: 'Account ID copied' });
        } catch { toast({ variant: 'destructive', title: 'Could not copy account ID' }); }
    };


    // Keep the previous dashboard layout, but query and paginate complete account data.
    useEffect(() => {
        if (!accountId || activeTab !== 'overview') return;
        const controller = new AbortController();
        void loadProfileMapPage(supabase, accountId, mapPage, true, controller.signal).then(data => {
            if (!controller.signal.aborted) { setMapRead(data); setMapsError(false); }
        }, () => { if (!controller.signal.aborted) setMapsError(true); });
        return () => controller.abort();
    }, [accountId, activeTab, mapPage, profileAttempt, supabase]);
    useEffect(() => {
        if (!accountId || activeTab !== 'overview') return;
        const controller = new AbortController();
        void loadProfileAnalytics(supabase, accountId, controller.signal).then(data => {
            if (!controller.signal.aborted) { setAnalytics(data); setAnalyticsError(false); }
        }, () => { if (!controller.signal.aborted) setAnalyticsError(true); });
        void loadRecordedMapCreations(supabase, accountId, controller.signal).then(data => {
            if (!controller.signal.aborted) setCreationCount(data);
        }, () => { if (!controller.signal.aborted) setCreationCount(null); });
        return () => controller.abort();
    }, [accountId, activeTab, profileAttempt, supabase]);

    const retryProfile = () => {
        setLoadedUserId(null); setMapRead(null); setMapsError(false);
        setAnalytics(null); setAnalyticsError(false); setCreationCount(null);
        setProfileAttempt(attempt => attempt + 1);
    };
    const setMapPageAndClear = (page: number) => { setMapRead(null); setMapsError(false); setMapPage(page); };

    if (isUserLoading || (user && loadedUserId !== user.id)) {
        return <ProfileLoading />;
    }

    if (user && profileErrorMessage) {
        return <div className="mx-auto max-w-lg space-y-4 px-5 py-16 text-center">
            <h1 className="text-2xl font-bold" role="alert">{profileErrorMessage}</h1>
            <Button onClick={retryProfile}>Retry</Button>
        </div>;
    }

    if (!user || !profile) {
        return (
            <div className="min-h-[calc(100dvh-var(--navbar-height))] bg-background flex items-center justify-center p-4 relative overflow-hidden">
                <div className="max-w-md w-full">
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
                                <Link href={`/login?redirect=${encodeURIComponent(typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/profile')}`}>Sign In to MindScape</Link>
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
                </div>
            </div>
        );
    }

    const labProvider = AI_LAB_PROVIDERS[config.provider];
    const LabProviderIcon = labProvider.icon;
    const labKeys: Record<AIProvider, AiLabKey> = {
        freellmapi: { value: freellmapiKeyInput, visible: showFreellmapiKey, saved: Boolean(profile.apiSettings?.freellmapiApiKey), placeholder: 'freellmapi-…', onChange: setFreellmapiKeyInput, onToggle: () => setShowFreellmapiKey(value => !value), onSave: handleSaveFreellmapiConfig, onDisconnect: handleDisconnectFreellmapiConfig },
        openrouter: { value: openRouterKeyInput, visible: showOpenRouterKey, saved: Boolean(profile.apiSettings?.openrouterApiKey), placeholder: 'sk-or-v1-…', onChange: setOpenRouterKeyInput, onToggle: () => setShowOpenRouterKey(value => !value), onSave: handleSaveOpenRouterKey, onDisconnect: handleDisconnectOpenRouterKey },
        nvidia: { value: nvidiaKeyInput, visible: showNvidiaKey, saved: Boolean(profile.apiSettings?.nvidiaApiKey), placeholder: 'nvapi-…', onChange: setNvidiaKeyInput, onToggle: () => setShowNvidiaKey(value => !value), onSave: handleSaveNvidiaKey, onDisconnect: handleDisconnectNvidiaKey },
        pollinations: { value: apiKeyInput, visible: showApiKey, saved: Boolean(profile.apiSettings?.pollinationsApiKey), placeholder: 'sk_…', onChange: setApiKeyInput, onToggle: () => setShowApiKey(value => !value), onSave: handleSaveApiKey, onDisconnect: handleDisconnectApiKey, saveLabel: 'Verify and save' },
    };
    const labKey = labKeys[config.provider];

    const joinedDate = profile.createdAt ? new Date(profile.createdAt) : null;
    const memberSince = joinedDate && !Number.isNaN(joinedDate.getTime())
        ? format(joinedDate, 'MMM yyyy')
        : 'New';

    const stats = {
        currentMaps: analytics?.maps ?? '—',
        totalMapsCreated: creationCount ?? '—',
        streak: profile.statistics.currentStreak || 0,
        nodes: analytics?.nodes ?? '—',
        expansions: profile.statistics.totalNestedExpansions || 0,
        images: profile.statistics.totalImagesGenerated || 0,
        studyMinutes: profile.statistics.totalStudyTimeMinutes || 0,
        avgNodesPerMap: analytics?.averageNodes ?? '—',
    };
    const userMaps = (mapRead?.maps || []).map(row => ({
        ...row,
        publicViews: row.is_public ? row.publicationViews ?? '—' : '—',
    }));
    const isSyncing = activeTab === 'overview' && !mapRead && !mapsError;
    const handleSyncStatus = retryProfile;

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
        { id: 'security', label: 'Security', icon: Lock, desc: 'Manage sign-in and account access' },
    ] as const;

    return (
        <div className="min-h-[calc(100dvh-var(--navbar-height))] lg:h-[calc(100dvh-var(--navbar-height))] bg-background text-foreground flex flex-col lg:flex-row lg:overflow-hidden selection:bg-primary/30 font-sans">
            {/* Welcome Setup Dialog for New Users */}
            {isSetupMode && !setupDismissed && !isEditing && (
                <Dialog open>
                    <DialogContent showCloseButton={false}
                        onOpenAutoFocus={event => { event.preventDefault(); event.currentTarget instanceof HTMLElement && event.currentTarget.focus(); }}
                        onEscapeKeyDown={event => event.preventDefault()}
                        onInteractOutside={event => event.preventDefault()}
                        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl p-5 sm:p-8">
                        <div className="text-center mb-8">
                            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-purple-600 to-violet-500 mb-4">
                                <Sparkles className="w-8 h-8 text-white" aria-hidden="true" />
                            </div>
                            <DialogTitle className="mb-2 text-2xl font-bold text-foreground">Welcome to MindScape!</DialogTitle>
                            <DialogDescription>Let&apos;s set up your profile. What should we call you?</DialogDescription>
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
                                />
                            </div>
                            
                            <Button
                                onClick={saveDisplayName}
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
                    </DialogContent>
                </Dialog>
            )}
            
            {/* Sidebar Navigation (Desktop) */}
            <aside aria-label="Profile sections" className="hidden lg:flex w-80 shrink-0 min-h-0 border-r border-border bg-background/60 backdrop-blur-xl flex-col z-20 relative h-full">
                <div className="p-6 xl:p-8 flex flex-col h-full min-h-0 overflow-y-auto overscroll-contain custom-scrollbar">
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
                                                <button type="button" onClick={saveDisplayName} disabled={isSaving || !editName.trim()} aria-label="Save name" className="p-1 text-emerald-400 hover:bg-emerald-500/10 rounded-lg transition-colors">
                                                    <Check className="h-3 w-3" aria-hidden="true" />
                                                </button>
                                                <button type="button" onClick={() => { setEditName(profile.displayName); setIsEditing(false); }} aria-label="Cancel editing name" className="p-1 text-muted-foreground hover:bg-white/5 rounded-lg transition-colors">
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
                                        onClick={copyAccountId}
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

                    {process.env.NEXT_PUBLIC_AGENT_BACKEND_URL && <a href="/profile/billing" className="block px-4 py-3 text-sm font-bold rounded-xl border border-border">Billing and subscriptions</a>}
                    {process.env.NEXT_PUBLIC_AGENT_DATA_ENABLED === "true" && <a href="/profile/files" className="block px-4 py-3 text-sm font-bold rounded-xl border border-border">Stored attachments</a>}
                    {/* Footer Actions */}
                    <div className="shrink-0 pt-6 border-t border-border">
                        <button
                            type="button"
                            onClick={handleLogout} disabled={isSigningOut}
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
            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto relative z-10 custom-scrollbar">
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
                                <span className="ml-2">Reload Stats</span>
                            </Button>
                        </div>
                    </header>

                    {/* Active Section Hub */}
                    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
                        {activeTab === 'overview' && (
                            <div className="space-y-8">
                                {/* Dashboard statistics use wider cards until the content area can fit eight. */}
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:grid-cols-8">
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
                                            key={stat.label}                                             className="relative min-w-0 overflow-hidden clay-inset p-3 rounded-xl transition-all duration-300 group flex flex-col gap-2"
                                        >
                                            <div className={`absolute top-0 right-0 w-12 h-12 bg-${stat.color}-500/5 rounded-full blur-xl group-hover:bg-${stat.color}-500/10 transition-colors`} />
                                            <div className="relative flex items-center gap-2">
                                                <div className={`p-1.5 rounded-lg bg-${stat.color}-500/10 border border-${stat.color}-500/20 transition-transform group-hover:scale-110 duration-500`}>
                                                    <stat.icon className={`h-3 w-3 text-${stat.color}-400`} />
                                                </div>
                                                <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400 leading-tight [overflow-wrap:anywhere]">{stat.label}</p>
                                            </div>
                                            <p className="relative text-xl font-black text-white tracking-tighter leading-none [overflow-wrap:anywhere]">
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
                                    {analytics && analytics.published + analytics.notPublished > 0 && (
                                        <div className="space-y-6">
                                            <div className="flex items-center gap-3 border-l-4 border-violet-500 pl-4 py-1">
                                                <div>
                                                    <h3 className="text-xl font-black text-white tracking-tight uppercase">Mindmap Analytics</h3>
                                                    <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">Deep metrics on your map ecosystem</p>
                                                </div>
                                            </div>
                                            <UserMapAnalytics analytics={analytics} />
                                        </div>
                                    )}

                                    {analyticsError && <p role="alert" className="text-sm text-muted-foreground">Map analytics could not be loaded. Reload Stats to try again.</p>}

                                    {/* Mindmaps Governance Table */}
                                    <div className="rounded-2xl bg-zinc-900/60 border border-white/5 p-8 relative overflow-hidden group">
                                        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[1px] bg-gradient-to-r from-transparent via-violet-500/50 to-transparent" />
                                        <div className="flex items-center justify-between mb-8 relative z-10">
                                            <div className="flex items-center gap-4">
                                                <div className="p-3 bg-blue-500/10 rounded-2xl border border-blue-500/20">
                                                    <Library className="h-5 w-5 text-blue-400" />
                                                </div>
                                                <div>
                                                    <h3 className="text-lg font-black text-white tracking-tight">Mindmap Index ({analytics ? analytics.maps + analytics.subMaps : '…'})</h3>
                                                    <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">Manage and access your map library</p>
                                                </div>
                                            </div>
                                        </div>

                                        {mapsError ? (
                                            <div role="alert" className="space-y-3 py-10 text-center">
                                                <p>Recent maps could not be loaded.</p>
                                                <Button variant="outline" onClick={retryProfile}>Retry</Button>
                                            </div>
                                        ) : !mapRead ? <p className="py-10 text-center text-sm text-muted-foreground" role="status">Loading saved maps...</p> : userMaps.length > 0 ? (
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
                                                                                {m.topic || 'Untitled Map'}
                                                                            </span>
                                                                            <span className="text-[8px] font-bold text-zinc-500 uppercase tracking-widest block mt-0.5">ID: {m.id?.substring(0, 8)}...</span>
                                                                        </div>
                                                                    </div>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <span className="text-[10px] font-bold text-zinc-400 family-mono">
                                                                        {m.created_at && !Number.isNaN(new Date(m.created_at).getTime()) ? format(new Date(m.created_at), 'dd/MM/yy HH:mm') : '—'}
                                                                    </span>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <span className="px-2 py-1 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[9px] font-black text-blue-400">{m.node_count ?? '—'}</span>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <span className="text-[10px] font-bold text-emerald-500 flex items-center justify-center gap-1.5" title="Community Views">
                                                                        <Eye className="h-3.5 w-3.5 text-emerald-600" />{m.publicViews}
                                                                    </span>
                                                                </td>
                                                                {/* Source Column */}
                                                                <td className="py-4 text-center">
                                                                    {(() => {
                                                                        const st = m.source_file_type;
                                                                        const isYouTube = m.source_url?.includes('youtube.com') || m.source_url?.includes('youtu.be') || st === 'youtube';
                                                                        const isMulti = st === 'multi';
                                                                        const icon = isYouTube ? '🎥' : st === 'pdf' ? '📄' : st === 'image' ? '🖼️' : st === 'website' || m.source_url ? '🌐' : isMulti ? '📦' : '📝';
                                                                        const color = isYouTube ? 'text-red-400 bg-red-500/10 border-red-500/20 hover:bg-red-500/20' : st === 'pdf' ? 'text-orange-400 bg-orange-500/10 border-orange-500/20 hover:bg-orange-500/20' : st === 'image' ? 'text-pink-400 bg-pink-500/10 border-pink-500/20 hover:bg-pink-500/20' : st === 'website' || m.source_url ? 'text-blue-400 bg-blue-500/10 border-blue-500/20 hover:bg-blue-500/20' : isMulti ? 'text-violet-400 bg-violet-500/10 border-violet-500/20 hover:bg-violet-500/20' : 'text-zinc-400 bg-zinc-500/10 border-zinc-500/20 hover:bg-zinc-500/20';
                                                                        const label = profileSourceLabel(m);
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
                                                                    <span className="text-[9px] font-black text-violet-400/80 uppercase tracking-tighter">{profileStoredModeLabel(m)}</span>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <span className={`text-[9px] font-black uppercase tracking-tighter ${
                                                                        m.depth === 'deep' ? 'text-blue-400' : m.depth === 'medium' ? 'text-indigo-400' : 'text-violet-400'
                                                                    }`}>{profileDepthLabel(m.depth)}</span>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <Badge variant="outline" className="bg-transparent border-zinc-800 text-[8px] font-black uppercase tracking-tighter text-cyan-400">
                                                                        {profilePersonaLabel(m.ai_persona)}
                                                                    </Badge>
                                                                </td>
                                                                <td className="py-4 text-right pr-2">
                                                                    <Button 
                                                                        variant="ghost" size="icon"
                                                                        aria-label={`Open ${m.topic || 'mind map'}`}
                                                                        className="h-8 w-8 rounded-lg hover:bg-primary/10 text-muted-foreground hover:text-accent transition-colors"
                                                                        onClick={() => window.open('/canvas?mapId=' + encodeURIComponent(m.id), '_blank', 'noopener,noreferrer')}
                                                                    >
                                                                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                                                                    </Button>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                                {(mapPage > 0 || mapRead.hasNext) && <nav aria-label="Saved maps pages" className="mt-4 flex items-center justify-between gap-2">
                                                    <Button variant="outline" size="sm" disabled={!mapPage} onClick={() => setMapPageAndClear(mapPage - 1)}>Previous</Button>
                                                    <span className="text-xs text-muted-foreground">Page {mapPage + 1}</span>
                                                    <Button variant="outline" size="sm" disabled={!mapRead.hasNext} onClick={() => setMapPageAndClear(mapPage + 1)}>Next</Button>
                                                </nav>}
                                            </div>
                                        ) : (
                                            <div className="py-16 text-center">
                                                <Map className="h-10 w-10 text-muted-foreground mx-auto mb-4" aria-hidden="true" />
                                                <p className="text-sm font-bold text-foreground uppercase tracking-wider">{mapPage ? "No maps on this page" : "No mind maps yet"}</p>
                                                <p className="text-xs text-muted-foreground mt-1">{mapPage ? "Go back to see earlier pages." : "Create a mind map on the home page to see it here."}</p>
                                                {mapPage > 0 && <Button variant="outline" size="sm" onClick={() => setMapPageAndClear(mapPage - 1)}>Previous page</Button>}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* ── Source Viewer Dialog ── */}
                        {selectedSourceMap && (
                            <SourceViewerDialog 
                                map={{ id: selectedSourceMap.id, topic: selectedSourceMap.topic ?? undefined, sourceUrl: selectedSourceMap.source_url ?? undefined }} ownerId={user.id}
                                onClose={() => setSelectedSourceMap(null)} 
                            />
                        )}

                        {activeTab === 'overview' && <FAQSection title="Profile FAQ" items={PROFILE_FAQS} showSearch />}
                        {activeTab === 'lab' && (
                            <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,0.56fr)]">
                                <section className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card" aria-labelledby="ai-lab-connection">
                                    <div className="flex items-start gap-3 border-b border-border p-5 sm:px-6">
                                        <span className="rounded-xl border border-violet-500/20 bg-violet-500/10 p-2.5 text-violet-300">
                                            <Key className="size-4" aria-hidden="true" />
                                        </span>
                                        <div>
                                            <h2 id="ai-lab-connection" className="text-base font-bold">AI Provider</h2>
                                            <p className="mt-1 text-sm text-muted-foreground">Choose the service MindScape uses for text generation.</p>
                                        </div>
                                    </div>
                                    <div className="space-y-4 p-5 sm:px-6">
                                        {labError && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 p-3 text-sm">
                                            <p>AI settings could not be loaded. Try again before making changes.</p>
                                            <Button type="button" variant="outline" size="sm" onClick={retryProfile}>Retry</Button>
                                        </div>}
                                        <div className="space-y-2">
                                            <Label htmlFor="ai-lab-provider" className="text-sm">Active provider</Label>
                                            <Select value={config.provider} disabled={isSavingKey || labError} onValueChange={handleProviderChange}>
                                                <SelectTrigger id="ai-lab-provider" className="h-11 w-full bg-background" aria-label="Active AI provider">
                                                    <SelectValue placeholder="Select a provider" />
                                                </SelectTrigger>
                                                <SelectContent className="z-[250]">
                                                    {Object.entries(AI_LAB_PROVIDERS).map(([value, option]) => (
                                                        <SelectItem key={value} value={value}>{option.name}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-4 rounded-xl border border-border bg-background/55 p-4">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <LabProviderIcon className="size-4 shrink-0 text-violet-300" aria-hidden="true" />
                                                    <h3 className="text-sm font-semibold">{labProvider.name} settings</h3>
                                                </div>
                                                {!labError && <span className={labKey.saved
                                                    ? 'rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-1 text-xs text-emerald-300'
                                                    : 'rounded-full border border-border px-2 py-1 text-xs text-muted-foreground'}>
                                                    {labKey.saved ? 'Personal key saved' : 'No personal key saved'}
                                                </span>}
                                            </div>
                                            {config.provider === 'freellmapi' && (
                                                <div className="space-y-2">
                                                    <Label htmlFor="ai-lab-endpoint">Endpoint base URL</Label>
                                                    <Input id="ai-lab-endpoint" type="url" value={freellmapiBaseUrlInput}
                                                        disabled={isSavingKey || labError}
                                                        onChange={event => setFreellmapiBaseUrlInput(event.target.value)}
                                                        placeholder="http://127.0.0.1:31415/v1" className="h-11 bg-background font-mono" />
                                                </div>
                                            )}
                                            <AiLabKeyField {...labKey} disabled={isSavingKey || labError} busy={isSavingKey} />
                                            {!labKey.saved && !labError && config.provider === 'pollinations' && <PollinationsKeySetup />}
                                            {!labKey.saved && !labError && labProvider.keyLink && (
                                                <a href={labProvider.keyLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-primary hover:underline">
                                                    Get a {labProvider.name} API key <ExternalLink className="size-3.5" aria-hidden="true" />
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                </section>
                                <section className="min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="ai-lab-provider-info">
                                    <h2 id="ai-lab-provider-info" className="text-sm font-bold">Connection details</h2>
                                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{labProvider.details}</p>
                                    {!labError && config.provider === 'freellmapi' && (
                                        <Button type="button" variant="outline" size="sm" className="mt-4 h-auto min-h-9 w-full whitespace-normal py-2"
                                            disabled={isTestingFreellmapi || isSavingKey} onClick={handleTestFreellmapiConnection}>
                                            {isTestingFreellmapi ? 'Testing shared connection…' : 'Test shared connection'}
                                        </Button>
                                    )}
                                    {!labError && config.provider === 'pollinations' && labKey.saved && (
                                        <div className="mt-4 flex items-baseline justify-between gap-3 rounded-xl border border-border bg-background/55 px-3 py-2.5">
                                            <span className="text-sm text-muted-foreground">Pollen balance</span>
                                            <span className="font-semibold tabular-nums">{pollenBalance == null ? 'Unavailable' : pollenBalance.toLocaleString()}</span>
                                        </div>
                                    )}
                                    <div className="mt-5 border-t border-border pt-4">
                                        <p className="text-sm font-medium">Looking for model or map defaults?</p>
                                        <Button type="button" variant="link" className="h-auto justify-start px-0 py-2" onClick={() => setActiveTab('preferences')}>
                                            Open Preferences <ChevronRight className="size-3.5" aria-hidden="true" />
                                        </Button>
                                    </div>
                                </section>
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
                                                    <Select
                                                        disabled={savingPreference}
                                                        value={profile.preferences.defaultMapAgentId
                                                            ? `agent:${profile.preferences.defaultMapAgentId}`
                                                            : 'standard'}
                                                        onValueChange={(value) => {
                                                            if (value === 'standard') {
                                                                void savePreferences({
                                                                    defaultMapAgentId: null,
                                                                    defaultMapAgentName: null,
                                                                });
                                                                return;
                                                            }
                                                            const agentId = value.slice('agent:'.length);
                                                            const match = mindmapAgents.find(agent => agent.id === agentId);
                                                            void savePreferences({
                                                                defaultMapAgentId: agentId,
                                                                defaultMapAgentName: match?.name || profile.preferences.defaultMapAgentName || null,
                                                            });
                                                        }}
                                                    >
                                                        <SelectTrigger aria-label="Default AI style" className="w-full h-9 bg-background/60 border-border rounded-lg px-3 text-xs font-semibold transition-colors">
                                                            <SelectValue placeholder={mindmapAgentsStatus === 'loading' ? 'Loading…' : 'Standard'} />
                                                        </SelectTrigger>
                                                        <SelectContent className="bg-popover border-border rounded-xl max-h-80">
                                                            <SelectItem
                                                                value="standard"
                                                                title="Uses MindScape’s default teaching style."
                                                                className="py-2.5 text-xs font-bold"
                                                            >
                                                                Standard
                                                            </SelectItem>
                                                            {profile.preferences.defaultMapAgentId && !mindmapAgents.some(agent => agent.id === profile.preferences.defaultMapAgentId) && (
                                                                <SelectItem value={`agent:${profile.preferences.defaultMapAgentId}`} className="py-2.5 text-xs font-bold">
                                                                    {profile.preferences.defaultMapAgentName || 'Saved persona'}
                                                                    {mindmapAgentsStatus === 'ready' ? ' · unavailable' : ''}
                                                                </SelectItem>
                                                            )}
                                                            {mindmapAgents.map((agent) => (
                                                                <SelectItem
                                                                    key={agent.id}
                                                                    value={`agent:${agent.id}`}
                                                                    title={agent.description?.trim() || agent.name}
                                                                    className="py-2.5 text-xs font-bold"
                                                                >
                                                                    <span className="inline-flex items-center gap-2">
                                                                        {agent.icon ? <AgentIcon icon={agent.icon} className="size-3.5 shrink-0" /> : null}
                                                                        <span>{agent.name}</span>
                                                                    </span>
                                                                </SelectItem>
                                                            ))}
                                                            {mindmapAgentsStatus === 'loading' && (
                                                                <p className="px-3 py-2 text-xs text-muted-foreground">Loading personas…</p>
                                                            )}
                                                            {mindmapAgentsStatus === 'unavailable' && (
                                                                <p className="px-3 py-2 text-xs text-muted-foreground">Couldn’t load personas.</p>
                                                            )}
                                                            {mindmapAgentsStatus === 'ready' && mindmapAgents.length === 0 && (
                                                                <p className="px-3 py-2 text-xs text-muted-foreground">No personas configured yet.</p>
                                                            )}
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
                                                            value={config.textModel || 'auto'}
                                                            onChange={handleSaveTextModelPreference}
                                                            disabled={isSavingKey || labError}
                                                            freeOnly={true}
                                                            className="w-full h-9 bg-black/40 border-white/5 rounded-lg px-3 text-xs font-bold truncate"
                                                        />
                                                    ) : config.provider === 'nvidia' ? (
                                                        <div className="flex items-center gap-2 w-full">
                                                            <div className="flex-1 px-3 py-2 bg-lime-500/10 border border-lime-500/20 rounded-lg">
                                                                <div className="flex items-center gap-1.5">
                                                                    <div className="w-1.5 h-1.5 rounded-full bg-lime-400 animate-pulse" />
                                                                    <span className="text-[10px] font-bold text-lime-400 truncate">
                                                                        Auto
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
                                                                        Auto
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
                                                            disabled={isSavingKey || labError}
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
                                                    <p className="text-xs text-muted-foreground break-all">{user.email ? 'Send a reset link to ' + user.email : 'No email is available for this account.'}</p>
                                                </div>
                                            </div>
                                            <Button
                                                variant="ghost"
                                                className="h-9 px-4 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-300 hover:bg-blue-500/20 text-xs font-bold uppercase tracking-wider transition-all shrink-0"
                                                onClick={handlePasswordReset}
                                                aria-label="Send reset link"
                                                disabled={isSendingReset || !user.email}
                                            >
                                                {isSendingReset ? 'Sending...' : 'Send Link'}
                                            </Button>
                                        </div>
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5">
                                            <div className="flex items-center gap-4">
                                                <div className="p-2.5 bg-orange-500/10 rounded-xl border border-orange-500/15">
                                                    <LogOut className="h-4 w-4 text-orange-400" aria-hidden="true" />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-bold text-foreground">Sign Out</p>
                                                    <p className="text-xs text-muted-foreground">Sign out on this device.</p>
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
                                    <AccountDeletionSection onSignInAgain={async () => {
                                        await signOut('local');
                                        router.replace('/login?redirect=' + encodeURIComponent('/profile?tab=security'));
                                    }} onDeleted={async () => {
                                        // The account and its server session are already deleted.
                                        try { await signOut('local'); } catch { /* Clear the visible private page even if local sign-out fails. */ }
                                        toast({ title: 'Account deleted' });
                                        window.location.replace('/');
                                    }} />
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
                                <span className="text-[7px] text-white/70 font-bold">{format(dateObj, 'd')}</span>
                            </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="bg-zinc-900 border-zinc-700 text-[10px] font-bold p-3 min-w-[180px]">
                            <p className="text-zinc-300 font-black mb-2 border-b border-zinc-700 pb-1">{format(dateObj, 'EEEE, MMM d')}</p>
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

type ProfileMetric = { label: string; value: number | string; icon: typeof Map; detail?: string };

function ProfileMetricSection({ id, title, icon: Icon, items }: {
    id: string; title: string; icon: typeof Map; items: ProfileMetric[];
}) {
    return (
        <section className="relative min-w-0 overflow-hidden rounded-2xl border border-white/5 bg-gradient-to-br from-zinc-900/60 to-zinc-900/40 p-4 sm:p-6">
            <div className="pointer-events-none absolute left-0 top-0 h-32 w-32 rounded-full bg-blue-500/5 blur-3xl" />
            <div className="relative">
                <div className="mb-4 flex items-center gap-2">
                    <div className="rounded-xl border border-blue-500/20 bg-blue-500/10 p-2">
                        <Icon className="size-4 text-blue-400" aria-hidden="true" />
                    </div>
                    <h3 id={id} className="text-sm font-bold text-white">{title}</h3>
                </div>
                <div role="region" aria-labelledby={id} tabIndex={0} className="overflow-x-auto rounded-xl pb-2 focus-visible:outline focus-visible:outline-primary">
                    <ul className="flex flex-nowrap gap-2">
                        {items.map(({ label, value, icon: ItemIcon, detail }) => (
                            <li key={label} className="flex min-w-[5.75rem] flex-1 flex-col justify-between rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                                <div className="flex items-center gap-1.5 text-xs text-zinc-300">
                                    <ItemIcon className="size-3.5 shrink-0 text-blue-400" aria-hidden="true" />
                                    <span>{label}</span>
                                </div>
                                <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-1">
                                    <span className="text-lg font-black tabular-nums text-white">{value}</span>
                                    {detail && <span className="text-[10px] tabular-nums text-zinc-400">{detail}</span>}
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        </section>
    );
}

function UserMapAnalytics({ analytics }: { analytics: Awaited<ReturnType<typeof loadProfileAnalytics>> }) {
    const total = analytics.published + analytics.notPublished;
    const percentage = (count: number) => (total ? Math.round(count / total * 100) : 0) + '%';
    const bucket = (items: { label: string; count: number }[], key: string, icon: typeof Map, label = key): ProfileMetric => {
        const value = items.find(item => item.label === key)?.count ?? 0;
        return { label, value, icon, detail: percentage(value) };
    };
    const sourceIcons: Record<string, typeof Map> = {
        Website: Globe, YouTube: Video, Image: ImageIcon, 'Multiple sources': Library,
    };

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <ProfileMetricSection id="profile-mode-heading" title="Maps by Mode" icon={Map} items={[
                    bucket(analytics.modes, 'Create Map', FileText, 'Single'),
                    bucket(analytics.modes, 'Saved comparison', Copy, 'Compare'),
                    bucket(analytics.modes, 'Combine Sources', Layers, 'Multi'),
                ]} />
                <ProfileMetricSection id="profile-depth-heading" title="Maps by Depth" icon={Layers} items={[
                    bucket(analytics.depths, 'Quick', Zap),
                    bucket(analytics.depths, 'Balanced', Layers),
                    bucket(analytics.depths, 'Detailed', Layers),
                ]} />
            </div>
            <ProfileMetricSection id="profile-source-heading" title="Maps by Source Type" icon={Globe}
                items={analytics.sources.map(({ label, count }) => ({
                    label, value: count, icon: sourceIcons[label] ?? FileText, detail: percentage(count),
                }))} />
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <ProfileMetricSection id="profile-submaps-heading" title="Sub-Maps Statistics" icon={Layers} items={[
                    { label: 'Sub-Maps', value: analytics.subMaps, icon: Layers },
                    { label: 'Parents', value: analytics.parents, icon: Map },
                    { label: 'Avg/Parent', value: analytics.parents > 0 ? analytics.averagePerParent?.toFixed(1) ?? '-' : '0', icon: Activity },
                ]} />
                <ProfileMetricSection id="profile-visibility-heading" title="Public vs Private" icon={Globe} items={[
                    { label: 'Public', value: analytics.published, icon: Globe },
                    { label: 'Not published', value: analytics.notPublished, icon: Lock },
                    { label: 'Public Rate', value: percentage(analytics.published), icon: Activity },
                ]} />
            </div>
            <ProfileMetricSection id="profile-persona-heading" title="Maps by Persona" icon={Brain} items={[
                bucket(analytics.personas, 'Teacher', BookOpen),
                bucket(analytics.personas, 'Concise', Zap),
                bucket(analytics.personas, 'Creative', Wand2),
                bucket(analytics.personas, 'Cognitive Sage', Brain),
                ...analytics.personas
                    .filter(item => !['Teacher', 'Concise', 'Creative', 'Cognitive Sage'].includes(item.label) && item.count > 0)
                    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
                    .map(item => ({ label: item.label, value: item.count, icon: Sparkles })),
            ]} />
        </div>
    );
}

type ProfileSource = { label: string; url?: string; text?: string };

function SourceViewerDialog({ map, ownerId, onClose }: { map: { id: string; topic?: string; sourceUrl?: string; sourceFileType?: string }; ownerId: string; onClose: () => void }) {
    const [sources, setSources] = useState<ProfileSource[] | null>(null);
    const [error, setError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let active = true;
        const load = async () => {
            try {
                const { data, error: readError } = await getSupabaseClient()
                    .from('map_sources')
                    .select('source_title, source_url, raw_content')
                    .eq('map_id', map.id)
                    .eq('user_id', ownerId)
                    .order('created_at', { ascending: true })
                    .limit(20);
                if (readError) throw readError;
                if (!active) return;
                const items: ProfileSource[] = (data || []).map(item => ({
                    label: item.source_title || 'Saved source',
                    url: profileSourceLink(item.source_url),
                    text: item.raw_content || undefined,
                }));
                const legacyLink = profileSourceLink(map.sourceUrl);
                if (!items.length && legacyLink) items.push({ label: map.topic || 'Original source', url: legacyLink });
                setSources(items);
            } catch {
                if (active) setError(true);
            }
        };
        void load();
        return () => { active = false; };
    }, [map.id, map.topic, map.sourceUrl, ownerId, attempt]);

    return (
        <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
            <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Map sources</DialogTitle>
                    <DialogDescription>{map.topic || 'Saved mind map'}</DialogDescription>
                </DialogHeader>
                {error ? (
                    <div role="alert" className="space-y-3">
                        <p>Saved sources could not be loaded.</p>
                        <Button variant="outline" onClick={() => { setError(false); setAttempt(value => value + 1); }}>Retry</Button>
                    </div>
                ) : sources === null ? <p role="status">Loading saved sources...</p>
                    : sources.length === 0 ? <p className="text-muted-foreground">No original source was saved for this map.</p>
                    : sources.map((source, index) => (
                        <article key={index} className="space-y-2 rounded-xl border p-4">
                            <h3 className="font-semibold">{source.label}</h3>
                            {source.url && <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-primary hover:underline">Open original <ExternalLink className="size-4" aria-hidden="true" /></a>}
                            {source.text && <details><summary className="cursor-pointer text-sm">Read saved extract</summary><p className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words text-sm text-muted-foreground">{source.text}</p></details>}
                            {!source.url && !source.text && <p className="text-sm text-muted-foreground">No preview was saved.</p>}
                        </article>
                    ))}
            </DialogContent>
        </Dialog>
    );
}

function AccountDeletionSection({ onSignInAgain, onDeleted }: {
    onSignInAgain: () => Promise<void>;
    onDeleted: () => Promise<void>;
}) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    const [confirmed, setConfirmed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [reauthenticate, setReauthenticate] = useState(false);
    const [error, setError] = useState('');
    const inFlight = useRef(false);

    const openDialog = (next: boolean) => {
        if (inFlight.current) return;
        if (next) { setReason(''); setConfirmed(false); setError(''); setReauthenticate(false); }
        setOpen(next);
    };

    const deleteAccount = async () => {
        if (!reason || !confirmed || inFlight.current) return;
        inFlight.current = true;
        setBusy(true);
        setError('');
        try {
            const result = await deleteOwnAccountAction({ reason, confirmed });
            if (!result.success) {
                setError(result.error);
                setReauthenticate(Boolean(result.reauthenticate));
                return;
            }
            setOpen(false);
            await onDeleted();
        } catch {
            setError('We could not confirm deletion. Try signing in again before retrying.');
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    return (
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
                <p className="text-sm font-bold text-foreground">Delete account</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Permanently remove your MindScape account and saved data.</p>
            </div>
            <Dialog open={open} onOpenChange={openDialog}>
                <DialogTrigger asChild>
                    <Button type="button" variant="outline" className="shrink-0 self-start border-destructive/40 text-destructive hover:text-destructive sm:self-auto">
                        Delete account
                    </Button>
                </DialogTrigger>
                <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Delete your account?</DialogTitle>
                        <DialogDescription>
                            Your account, saved maps, chats, and original Community posts and share links will be removed.
                            Copies saved by other people are not deleted. This can’t be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <form className="space-y-4" onSubmit={event => { event.preventDefault(); void deleteAccount(); }}>
                        <fieldset disabled={busy || reauthenticate} aria-describedby="account-exit-reason-help" className="min-w-0">
                            <legend className="mb-2 text-sm font-medium">What&apos;s the main reason you&apos;re leaving?</legend>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {ACCOUNT_EXIT_REASONS.map(([value, label]) => (
                                    <label key={value} className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:opacity-60">
                                        <input type="radio" name="account-exit-reason" value={value} checked={reason === value}
                                            onChange={() => setReason(value)} className="size-4 shrink-0 accent-primary" />
                                        <span>{label}</span>
                                    </label>
                                ))}
                            </div>
                            <p id="account-exit-reason-help" className="mt-2 text-xs text-muted-foreground">No typing needed. We keep only the total for each reason, not your identity.</p>
                        </fieldset>
                        <label className="flex items-start gap-2 text-sm">
                            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={confirmed}
                                onChange={event => setConfirmed(event.target.checked)} disabled={busy || reauthenticate} />
                            <span>I understand this is permanent.</span>
                        </label>
                        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                        <div className="flex flex-wrap justify-end gap-2">
                            <Button type="button" variant="outline" disabled={busy} onClick={() => openDialog(false)}>Cancel</Button>
                            {reauthenticate ? (
                                <Button type="button" disabled={busy} onClick={async () => {
                                    if (inFlight.current) return;
                                    inFlight.current = true;
                                    setBusy(true);
                                    try { await onSignInAgain(); }
                                    catch { setError('Could not sign out. Try again.'); }
                                    finally { inFlight.current = false; setBusy(false); }
                                }}>Sign in again</Button>
                            ) : (
                                <Button type="submit" variant="destructive" disabled={busy || !reason || !confirmed}>
                                    {busy ? 'Deleting account…' : 'Permanently delete account'}
                                </Button>
                            )}
                        </div>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}

function ProfileAccount() {
    const { user } = useAuth();
    return <ProfileContent key={user?.id ?? 'guest'} />;
}

export default function ProfilePage() {
    return (
        <Suspense fallback={<ProfileLoading />}>
            <ProfileAccount />
        </Suspense>
    );
}

