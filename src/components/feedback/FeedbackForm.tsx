'use client';

import React, { useState, useRef } from 'react';
import { useForm, useWatch, SubmitHandler } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { FeedbackSchema, FeedbackInput } from '@/ai/schemas/feedback-schema';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { 
    Bug, 
    Sparkles, 
    Lightbulb, 
    Loader2, 
    Send, 
    CheckCircle2, 
    ChevronLeft,
    Upload,
    X,
    Image as ImageIcon,
    FileText,
    ArrowRight,
    Hash
} from 'lucide-react';

import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { submitFeedbackAction, uploadFeedbackAttachmentAction } from '@/app/actions/feedback';

type Step = 'CATEGORY' | 'DETAILS' | 'REVIEW';

const CATEGORIES = [
    { id: 'BUG', label: 'Report Bug', icon: Bug, color: 'text-red-400', bg: 'bg-red-500/10', border: 'border-red-500/30', activeBorder: 'border-red-500', activeShadow: 'shadow-[0_0_30px_rgba(239,68,68,0.3)]', glow: 'bg-red-500', desc: 'Something is broken or not working' },
    { id: 'SUGGESTION', label: 'Suggestion', icon: Lightbulb, color: 'text-blue-400', bg: 'bg-blue-500/10', border: 'border-blue-500/30', activeBorder: 'border-blue-500', activeShadow: 'shadow-[0_0_30px_rgba(59,130,246,0.3)]', glow: 'bg-blue-500', desc: 'Idea to improve existing feature' },
    { id: 'FEATURE', label: 'New Feature Request', icon: Sparkles, color: 'text-violet-400', bg: 'bg-violet-500/10', border: 'border-violet-500/30', activeBorder: 'border-violet-500', activeShadow: 'shadow-[0_0_30px_rgba(139,92,246,0.3)]', glow: 'bg-violet-500', desc: 'Request a new feature to be added' },
] as const;

export const FeedbackForm: React.FC<{ userId?: string, userName?: string, userEmail?: string }> = ({ userId, userName, userEmail }) => {
    const { toast } = useToast();
    const [step, setStep] = useState<Step>('CATEGORY');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submittedId, setSubmittedId] = useState<string | null>(null);
    const [files, setFiles] = useState<File[]>([]);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const {
        register,
        handleSubmit,
        setValue,
        control,
        reset,
        trigger,
        formState: { errors }
    } = useForm<FeedbackInput>({
        resolver: zodResolver(FeedbackSchema),
        defaultValues: {
            type: 'BUG', // Start with BUG to avoid undefined
            priority: 'MEDIUM',
            status: 'OPEN',
            title: '',
            description: '',
            affectedArea: '',
            userEmail: userEmail || '',
            userId: userId || '',
            userName: userName || '',
            attachments: [],
        }
    });

    const [selectedType, rawTitle, rawDescription, priority, rawAffectedArea] = useWatch({
        control,
        name: ['type', 'title', 'description', 'priority', 'affectedArea'],
    });
    const title = rawTitle || '';
    const description = rawDescription || '';
    const affectedArea = rawAffectedArea || '';

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const newFiles = Array.from(e.target.files);
            setFiles(prev => [...prev, ...newFiles].slice(0, 3)); // Max 3 files
        }
    };

    const removeFile = (index: number) => {
        setFiles(prev => prev.filter((_, i) => i !== index));
    };

    const uploadFiles = async (feedbackId: string): Promise<string[]> => {
        if (files.length === 0) return [];

        const urls: string[] = [];
        for (const file of files) {
            const formData = new FormData();
            formData.append('folderId', feedbackId);
            formData.append('file', file);
            const uploadResult = await uploadFeedbackAttachmentAction(formData);

            if (!uploadResult.success || !uploadResult.url) {
                console.error('Upload error:', uploadResult.error);
                toast({
                    title: 'Attachment upload skipped',
                    description: uploadResult.error || `${file.name} could not be uploaded.`,
                    variant: 'destructive',
                });
                continue;
            }

            urls.push(uploadResult.url);
        }
        return urls;
    };

    const onInvalid = (formErrors: Record<string, { message?: string }>) => {
        const firstMsg = Object.values(formErrors).find((e) => e?.message)?.message;
        toast({
            title: 'Please check your input',
            description: firstMsg || 'Some fields need attention before sending.',
            variant: 'destructive',
        });
    };

    const onSubmit: SubmitHandler<FeedbackInput> = async (data) => {
        setIsSubmitting(true);
        try {
            const attachmentFolder = crypto.randomUUID();
            const attachmentUrls = await uploadFiles(attachmentFolder);
            const submissionData = {
                ...data,
                attachments: attachmentUrls,
            };

            const result = await submitFeedbackAction(submissionData);

            if (result.success) {
                const trackingId = String(result.trackingId || result.id || 'UNKNOWN');
                setSubmittedId(trackingId);
                toast({ title: "Feedback Sent!", description: `Your tracking ID: ${trackingId}` });
                
                try {
                    const { logAdminActivityAction } = await import('@/app/actions');
                    await logAdminActivityAction({
                        type: 'FEEDBACK_SUBMITTED',
                        targetId: trackingId,
                        targetType: 'feedback',
                        details: `New feedback: ${data.title}`,
                        performedBy: userId || 'anonymous',
                        performedByEmail: data.userEmail || 'anonymous',
                        metadata: {
                            category: data.type,
                            priority: data.priority
                        }
                    });
                } catch (logErr) {
                    console.error('Failed to log feedback submission:', logErr);
                }

                reset();
                setFiles([]);
            } else {
                throw new Error(result.error || 'Submission failed');
            }
        } catch (error) {
            console.error('Feedback submission error:', error);
            toast({ variant: "destructive", title: "Error", description: "Something went wrong sending your feedback. Please try again." });
        } finally {
            setIsSubmitting(false);
        }
    };

    const nextStep = async () => {
        if (step === 'CATEGORY') setStep('DETAILS');
        else if (step === 'DETAILS') {
            const isValid = await trigger(['title', 'affectedArea', 'description']);
            if (isValid) setStep('REVIEW');
        }
    };

    if (submittedId) {
        return (
            <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="max-w-xl mx-auto p-12 border border-white/10 bg-zinc-900/60 backdrop-blur-3xl shadow-2xl ring-1 ring-white/10 rounded-[3rem] text-center space-y-6 relative overflow-hidden"
            >
                <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-primary/40 to-transparent" />
                <div className="mx-auto w-20 h-20 bg-emerald-500/10 rounded-3xl flex items-center justify-center border border-emerald-500/30">
                    <CheckCircle2 className="w-10 h-10 text-emerald-500" />
                </div>
                <div className="space-y-2">
                    <h2 className="text-4xl font-black uppercase tracking-tighter text-white leading-none font-orbitron">Thank You!</h2>
                    <div className="flex items-center justify-center gap-2 pt-2">
                        <Hash className="w-4 h-4 text-primary" />
                        <span className="text-primary font-black font-mono text-sm tracking-wider">{submittedId}</span>
                    </div>
                </div>
                <p className="text-zinc-400 text-xs font-semibold leading-relaxed max-w-xs mx-auto font-sans">
                    We&apos;ve received your feedback and will look at it soon. Keep this ID for reference.
                </p>
                <Button 
                    variant="outline" 
                    onClick={() => {setSubmittedId(null); setStep('CATEGORY');}}
                    className="mt-6 border-white/10 bg-zinc-900 hover:bg-zinc-800 text-white rounded-2xl h-14 w-full font-black uppercase tracking-widest text-[10px] font-orbitron"
                >
                    Send More Feedback
                </Button>
            </motion.div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto space-y-8">
            <div className="flex items-center justify-between px-10">
                {['Category', 'Details', 'Review'].map((s, i) => {
                    const stepName = ['CATEGORY', 'DETAILS', 'REVIEW'][i];
                    const isPassed = ['CATEGORY', 'DETAILS', 'REVIEW'].indexOf(step) >= i;
                    const isActive = step === stepName;
                    return (
                        <div key={s} className="flex flex-col items-center gap-2">
                           <div className={cn("h-1.5 rounded-full transition-all duration-500", 
                                isActive ? 'w-12 bg-primary shadow-[0_0_10px_rgba(139,92,246,0.5)]' : 
                                isPassed ? 'w-6 bg-primary/40' : 'w-6 bg-zinc-800'
                           )} />
                           <span className={cn("text-[10px] font-black uppercase tracking-widest font-sans", isActive ? 'text-primary' : 'text-zinc-600')}>{s}</span>
                        </div>
                    );
                })}
            </div>

            <Card className="relative border border-white/10 bg-zinc-900/60 backdrop-blur-3xl shadow-2xl ring-1 ring-white/10 rounded-[3rem] overflow-hidden">
                <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-primary/40 to-transparent" />
                <CardContent className="p-10">
                    <form onSubmit={handleSubmit(onSubmit as any, onInvalid as any)}>
                        <AnimatePresence mode="wait">
                            {step === 'CATEGORY' && (
                                <motion.div 
                                    key="cat"
                                    initial={{ opacity: 0, x: 20 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -20 }}
                                    transition={{ duration: 0.5, ease: "easeOut" }}
                                    className="space-y-8"
                                >
                                    <div className="space-y-4 text-center mb-4">
                                        <h2 className="text-2xl font-black uppercase tracking-[0.1em] text-white font-orbitron">Choose a Category</h2>
                                        <p className="text-zinc-500 text-[10px] font-black uppercase tracking-[0.2em] font-sans">What are you sharing with us?</p>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {CATEGORIES.map((cat) => {
                                            const Icon = cat.icon;
                                            const isActive = selectedType === cat.id;
                                            return (
                                                <button
                                                    key={cat.id}
                                                    type="button"
                                                    onClick={() => {
                                                        setValue('type', cat.id as any);
                                                        nextStep();
                                                    }}
                                                    className={cn(
                                                        'relative p-5 rounded-[1.5rem] border text-left transition-all duration-300 group overflow-hidden',
                                                        isActive 
                                                            ? `${cat.bg} ${cat.activeBorder} ${cat.activeShadow} scale-[1.02]` 
                                                            : 'bg-zinc-900/50 border-white/5 group-hover:border-white/10'
                                                    )}
                                                >
                                                    <div className={cn(
                                                        'absolute inset-0 transition-all duration-300',
                                                        isActive ? cat.bg : 'group-hover:bg-zinc-900/80'
                                                    )} />
                                                    
                                                    <div className={cn(
                                                        'absolute inset-0 opacity-0 transition-opacity duration-300',
                                                        isActive ? 'opacity-100' : 'group-hover:opacity-100'
                                                    )}>
                                                        <div className={cn('absolute inset-0', cat.bg)} />
                                                    </div>
                                                    
                                                    <div className="relative z-10">
                                                        <div className={cn(
                                                            'w-14 h-14 rounded-2xl flex items-center justify-center mb-4 transition-all duration-300 border-2',
                                                            isActive 
                                                                ? `${cat.bg} ${cat.activeBorder} shadow-lg` 
                                                                : 'bg-white/5 border-white/10 group-hover:border-white/20'
                                                        )}>
                                                            <Icon className={cn(
                                                                'w-7 h-7 transition-all duration-300',
                                                                isActive 
                                                                    ? `${cat.color} drop-shadow-lg` 
                                                                    : `text-zinc-500 group-hover:${cat.color}`
                                                            )} />
                                                        </div>
                                                        
                                                        <div className="space-y-1">
                                                            <h3 className={cn(
                                                                'font-black uppercase tracking-tight text-sm font-orbitron transition-colors duration-300',
                                                                isActive 
                                                                    ? 'text-white' 
                                                                    : 'text-zinc-400 group-hover:text-white'
                                                            )}>
                                                                {cat.label}
                                                            </h3>
                                                            <p className={cn(
                                                                'text-[10px] font-medium uppercase tracking-widest font-sans leading-tight transition-colors duration-300',
                                                                isActive 
                                                                    ? 'text-zinc-300' 
                                                                    : 'text-zinc-600 group-hover:text-zinc-400'
                                                            )}>
                                                                {cat.desc}
                                                            </p>
                                                        </div>
                                                        
                                                        {isActive && (
                                                            <div className="absolute top-4 right-4">
                                                                <div className={cn('w-2.5 h-2.5 rounded-full animate-pulse', cat.glow)} />
                                                            </div>
                                                        )}
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </motion.div>
                            )}

                            {step === 'DETAILS' && (
                                <motion.div 
                                    key="details"
                                    initial={{ opacity: 0, x: 20 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -20 }}
                                    transition={{ duration: 0.5, ease: "easeOut" }}
                                    className="space-y-8"
                                >
                                    <div className="flex items-center gap-4 mb-4">
                                        <button type="button" aria-label="Go back" onClick={() => setStep('CATEGORY')} className="p-3 rounded-2xl bg-white/5 text-zinc-400 hover:text-white transition-all duration-300">
                                            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                                        </button>
                                        <div className="space-y-0.5">
                                            <h2 className="text-2xl font-black uppercase tracking-tight text-white font-orbitron">Tell Us More</h2>
                                            <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-widest font-sans">{selectedType} Feedback</p>
                                        </div>
                                    </div>

                                    <div className="space-y-6">
                                        <div className="space-y-2">
                                            <Label htmlFor="feedback-title" className="text-zinc-300 text-[10px] font-black uppercase tracking-widest font-sans px-1">Give it a Title</Label>
                                            <Input 
                                                id="feedback-title"
                                                {...register('title')}
                                                placeholder="What is this about?"
                                                className="bg-black/40 border-white/5 h-16 rounded-[1.5rem] text-white px-8 font-sans placeholder:text-zinc-400 focus:border-primary/50 transition-all focus:bg-black/60 outline-none"
                                            />
                                            {errors.title && <p className="text-destructive text-[9px] font-black uppercase tracking-widest px-2">{errors.title.message}</p>}
                                        </div>

                                        <div className="space-y-2">
                                            <Label htmlFor="feedback-area" className="text-zinc-300 text-[10px] font-black uppercase tracking-widest font-sans px-1">Affected Page / Area <span className="text-zinc-400 normal-case tracking-normal font-normal">(optional)</span></Label>
                                            <Input 
                                                id="feedback-area"
                                                aria-invalid={Boolean(errors.affectedArea)}
                                                aria-describedby={errors.affectedArea ? "feedback-area-error" : undefined}
                                                {...register('affectedArea')}
                                                placeholder="e.g. Canvas page, Sign in card, Navbar"
                                                className="bg-black/40 border-white/5 h-16 rounded-[1.5rem] text-white px-8 font-sans placeholder:text-zinc-400 focus:border-primary/50 transition-all focus:bg-black/60 outline-none"
                                            />
                                            {errors.affectedArea && <p id="feedback-area-error" className="text-destructive text-[9px] font-black uppercase tracking-widest px-2">Affected area must be at most 120 characters.</p>}
                                        </div>

                                        <div className="space-y-2">
                                            <div className="flex justify-between items-center px-1">
                                                <Label htmlFor="feedback-description" className="text-zinc-300 text-[10px] font-black uppercase tracking-widest font-sans">
                                                    More Details
                                                </Label>
                                            </div>
                                            <Textarea 
                                                id="feedback-description"
                                                {...register('description')}
                                                placeholder="Tell us everything about your idea or the problem you found..."
                                                className="bg-black/40 border-white/5 min-h-[160px] rounded-[1.5rem] text-white p-8 font-sans placeholder:text-zinc-400 focus:border-primary/50 transition-all focus:bg-black/60 outline-none resize-none leading-relaxed"
                                            />
                                            {errors.description && <p className="text-destructive text-[9px] font-black uppercase tracking-widest px-2">{errors.description.message}</p>}
                                        </div>

                                        <div className="space-y-3">
                                            <Label className="text-zinc-300 text-[10px] font-black uppercase tracking-widest font-sans px-1">How important is this?</Label>
                                            <div className="flex gap-2 p-1 bg-black/40 rounded-2xl border border-white/5">
                                                {['LOW', 'MEDIUM', 'HIGH'].map((p) => (
                                                    <button
                                                        key={p}
                                                        type="button"
                                                        aria-pressed={priority === p}
                                                        onClick={() => setValue('priority', p as any)}
                                                        className={cn(`
                                                            flex-1 h-12 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all duration-500
                                                            ${priority === p 
                                                                ? 'bg-primary/20 text-white border border-primary/40' 
                                                                : 'text-zinc-400 hover:text-zinc-200'}
                                                        `)}
                                                    >
                                                        {p}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="space-y-4">
                                            <Label htmlFor="feedback-files" className="text-zinc-300 text-[10px] font-black uppercase tracking-widest font-sans px-1">Upload Images (Optional)</Label>
                                            <div 
                                                role="button"
                                                tabIndex={0}
                                                aria-label="Add feedback attachment files"
                                                onClick={() => fileInputRef.current?.click()}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                        e.preventDefault();
                                                        fileInputRef.current?.click();
                                                    }
                                                }}
                                                className="border-2 border-dashed border-white/5 rounded-[2rem] p-10 text-center bg-black/20 hover:bg-black/40 hover:border-primary/30 cursor-pointer transition-all duration-500 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            >
                                                <input 
                                                    id="feedback-files"
                                                    type="file" 
                                                    ref={fileInputRef} 
                                                    onChange={handleFileChange}
                                                    multiple 
                                                    aria-label="Upload feedback attachments"
                                                    className="hidden"
                                                    accept="image/*,video/*,.pdf" 
                                                />
                                                <Upload className="w-10 h-10 text-zinc-400 mx-auto mb-4 group-hover:text-primary transition-all duration-500" aria-hidden="true" />
                                                <p className="text-xs font-black text-zinc-300 uppercase tracking-widest font-orbitron">Add your files</p>
                                                <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-widest mt-2 font-sans">Max 3 files • Images/PDFs</p>
                                            </div>

                                            {files.length > 0 && (
                                                <div className="grid grid-cols-1 gap-2 mt-4">
                                                    {files.map((f, i) => (
                                                        <div key={i} className="flex items-center justify-between p-4 rounded-xl bg-black/40 border border-white/5">
                                                            <div className="flex items-center gap-4">
                                                                {f.type.startsWith('image/') ? <ImageIcon className="w-4 h-4 text-primary" aria-hidden="true" /> : <FileText className="w-4 h-4 text-blue-400" aria-hidden="true" />}
                                                                <span className="text-[10px] font-bold font-mono text-zinc-300 tracking-wider truncate max-w-[200px]">{f.name}</span>
                                                            </div>
                                                            <button type="button" aria-label={`Remove ${f.name}`} onClick={(e) => {e.stopPropagation(); removeFile(i)}} className="p-1.5 hover:bg-destructive/10 rounded-lg transition-colors group">
                                                                <X className="w-3.5 h-3.5 text-zinc-400 group-hover:text-destructive" aria-hidden="true" />
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <Button 
                                        type="button"
                                        onClick={nextStep}
                                        className="w-full h-16 bg-primary text-white hover:brightness-110 hover:scale-[1.02] active:scale-[0.98] rounded-[1.5rem] font-black uppercase tracking-widest text-[10px] font-orbitron gap-3 group shadow-lg transition-all duration-500"
                                    >
                                        Check Your Message <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform" />
                                    </Button>
                                </motion.div>
                            )}

                            {step === 'REVIEW' && (
                                <motion.div 
                                    key="review"
                                    initial={{ opacity: 0, x: 20 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -20 }}
                                    transition={{ duration: 0.5, ease: "easeOut" }}
                                    className="space-y-8"
                                >
                                    <div className="flex items-center gap-4 mb-4">
                                        <button type="button" aria-label="Go back" onClick={() => setStep('DETAILS')} className="p-3 rounded-2xl bg-white/5 text-zinc-400 hover:text-white transition-all duration-300">
                                            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                                        </button>
                                        <div className="space-y-0.5">
                                            <h2 className="text-2xl font-black uppercase tracking-tight text-white font-orbitron">Last Check</h2>
                                            <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest font-sans">Does everything look right?</p>
                                        </div>
                                    </div>

                                    <div className="space-y-6">
                                        <div className="relative p-10 rounded-[2.5rem] bg-black/40 border border-white/5 space-y-8 overflow-hidden group">
                                            <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-primary/20 to-transparent" />
                                            
                                            <div className="flex items-start justify-between">
                                                <div className="space-y-1.5">
                                                    <p className="text-[9px] font-black text-zinc-600 uppercase tracking-widest px-0.5 font-sans">Category</p>
                                                    <p className="text-lg font-black text-primary uppercase italic font-orbitron">{selectedType}</p>
                                                </div>
                                                <div className="text-right space-y-1.5">
                                                    <p className="text-[9px] font-black text-zinc-600 uppercase tracking-widest px-0.5 font-sans">Importance</p>
                                                    <p className={cn("text-sm font-black uppercase font-orbitron", 
                                                        priority === 'HIGH' ? 'text-red-400' : priority === 'MEDIUM' ? 'text-amber-400' : 'text-zinc-500'
                                                    )}>{priority}</p>
                                                </div>
                                            </div>
                                            
                                            <div className="space-y-2">
                                                <p className="text-[9px] font-black text-zinc-600 uppercase tracking-widest px-0.5 font-sans">Your Title</p>
                                                <p className="text-white font-bold text-sm font-sans tracking-wide">{title}</p>
                                            </div>

                                            {affectedArea && (
                                                <div className="space-y-2">
                                                    <p className="text-[9px] font-black text-zinc-600 uppercase tracking-widest px-0.5 font-sans">Affected Area</p>
                                                    <p className="text-zinc-300 font-bold text-sm font-sans tracking-wide">{affectedArea}</p>
                                                </div>
                                            )}

                                            <div className="space-y-2">
                                                <p className="text-[9px] font-black text-zinc-600 uppercase tracking-widest px-0.5 font-sans">Your Message</p>
                                                <p className="text-zinc-400 text-xs leading-relaxed line-clamp-6 font-sans italic opacity-90">&ldquo;{description}&rdquo;</p>
                                            </div>

                                            {files.length > 0 && (
                                                <div className="space-y-2">
                                                    <p className="text-[9px] font-black text-zinc-600 uppercase tracking-widest px-0.5 font-sans">Files Added</p>
                                                    <div className="flex gap-1.5">
                                                        {files.map((_, i) => (
                                                            <div key={i} className="h-1.5 w-10 rounded-full bg-primary/40" />
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {!userId && (
                                            <div className="space-y-3 px-2">
                                                <Label htmlFor="feedback-email" className="text-zinc-300 text-[9px] font-black uppercase tracking-widest px-1 text-center block font-sans">Your Email (Optional)</Label>
                                                <Input 
                                                    id="feedback-email"
                                                    {...register('userEmail')}
                                                    placeholder="Where can we contact you?"
                                                    className="bg-black/40 border-white/5 h-16 rounded-[1.5rem] text-white px-8 font-sans placeholder:text-zinc-400 focus:border-primary/50 transition-all focus:bg-black/60 outline-none text-center"
                                                />
                                                {errors.userEmail && <p className="text-destructive text-[9px] font-black uppercase tracking-widest text-center">{errors.userEmail.message}</p>}
                                            </div>
                                        )}
                                    </div>

                                    <div className="space-y-6 pt-4">
                                        <Button 
                                            disabled={isSubmitting}
                                            type="submit"
                                            className="w-full h-18 bg-primary hover:brightness-110 hover:scale-[1.02] active:scale-[0.98] text-white rounded-[1.8rem] font-black uppercase tracking-widest text-[10px] font-orbitron gap-4 group shadow-xl transition-all duration-500 h-16"
                                        >
                                            {isSubmitting ? (
                                                <>
                                                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> Sending...
                                                </>
                                            ) : (
                                                <>
                                                    <Send className="w-5 h-5 transition-transform duration-500" aria-hidden="true" /> Send Feedback
                                                </>
                                            )}
                                        </Button>
                                        <p className="text-[8px] text-zinc-400 font-black uppercase tracking-widest text-center px-4 leading-relaxed font-sans">
                                            Thank you for helping us make MindScape better.
                                        </p>
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </form>
                </CardContent>
            </Card>
        </div>
    );
};
