'use client';

import { Skeleton } from '@/components/ui/skeleton';
import { useState, useEffect } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sparkles, Zap, Monitor, Cloud, Brain, BrainCircuit, List } from 'lucide-react';
import { cn } from '@/lib/utils';

type ModelItem = {
    value: string;
    label: string;
    icon: any;
    isFree: boolean;
};

/**
 * Mapping helper to transform API JSON to UI-friendly model items
 */
function mapModelsToUI(apiModels: any[], type: 'text' | 'image'): ModelItem[] {
    return apiModels.map(m => {
        const name = m.id || m.name || 'unknown';
        
        // Dynamic Labeling
        const label = name
            .split('-')
            .map((s: string) => s.charAt(0).toUpperCase() + s.slice(1))
            .join(' ')
            .replace('Gptimage', 'GPT Image')
            .replace('Zimage', 'Z-Image')
            .replace('Qwen', 'Qwen')
            .replace('Deepseek', 'DeepSeek')
            .replace('Gemini', 'Gemini')
            .replace('Mistral', 'Mistral');

        // Icon Assignment
        let Icon = Cloud;
        if (type === 'image') {
            if (name.includes('flux')) Icon = Zap;
            else if (name.includes('turbo') || name.includes('zimage')) Icon = Sparkles;
            else if (name.includes('gpt') || name.includes('brain')) Icon = Brain;
            else if (name.includes('qwen')) Icon = Cloud;
            else if (name.includes('klein')) Icon = Monitor;
        } else {
            if (name.includes('gpt') || name.includes('openai')) Icon = Brain;
            else if (name.includes('deepseek')) Icon = BrainCircuit;
            else if (name.includes('gemini')) Icon = Sparkles;
            else if (name.includes('mistral')) Icon = List;
            else if (name.includes('qwen')) Icon = Cloud;
        }

        return {
            value: name,
            label,
            icon: Icon,
            isFree: m.isFree === true
        };
    });
}

interface ModelSelectorProps {
    value: string;
    onChange: (value: string) => void;
    className?: string;
    freeOnly?: boolean;
    disabled?: boolean;
    type?: 'text' | 'image';
}

import { useAIConfig } from '@/contexts/ai-config-context';

/**
 * Compact model selector for inline use
 */
export function CompactModelSelector({ value, onChange, className, freeOnly = false, type = 'image', disabled = false }: ModelSelectorProps) {
    const { config } = useAIConfig();
    const [availableModels, setAvailableModels] = useState<ModelItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const controller = new AbortController();
        const loadModels = async () => {
            setIsLoading(true);
            setAvailableModels([]);
            try {
                const res = await fetch('/api/models?type=' + type + '&provider=' + config.provider, { signal: controller.signal });
                if (!res.ok) throw new Error('Model catalog unavailable');
                const data = await res.json();
                if (!controller.signal.aborted && Array.isArray(data.models)) setAvailableModels(mapModelsToUI(data.models, type));
            } catch {
                // Keep the list empty instead of showing stale choices from another provider.
            } finally {
                if (!controller.signal.aborted) setIsLoading(false);
            }
        };
        void loadModels();
        return () => controller.abort();
    }, [type, config.provider]);

    // freeOnly: use the isFree flag from the API
    const models = freeOnly 
      ? availableModels.filter(m => m.isFree) 
      : availableModels;
    if (isLoading && models.length === 0) return <Skeleton className={cn("h-9 w-24 rounded-lg", className)} />;
    
    const selectedModel = models.find(m => m.value === value);
    if (!models.length) return <span role="status" className="text-xs text-muted-foreground">No compatible models available</span>;

    return (
        <Select value={selectedModel?.value ?? ''} onValueChange={onChange} disabled={disabled || isLoading}>
            <SelectTrigger className={cn("w-full h-9 bg-black/40 border-white/5 rounded-lg px-3 text-xs font-bold transition-colors", className)}>
                <SelectValue placeholder="Choose a model" />
            </SelectTrigger>
            <SelectContent className="z-[250] bg-zinc-900 border-zinc-800 rounded-xl">
                {models.map(model => (
                    <SelectItem
                        key={model.value}
                        value={model.value}
                        className="py-2.5 text-xs font-bold focus:bg-white/5 focus:text-white rounded-lg cursor-pointer transition-colors"
                    >
                        <div className="flex items-center justify-between w-full min-w-[180px] gap-3 pr-2">
                            <div className="flex items-center gap-2">
                                <model.icon className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white" />
                                <span className="truncate">{model.label}</span>
                            </div>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-md font-mono uppercase tracking-wider ${model.isFree ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'}`}>
                                {model.isFree ? (config.provider === 'pollinations' ? 'Quest eligible' : 'Free') : 'Paid'}
                            </span>
                        </div>
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}
