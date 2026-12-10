import {
    Activity, Anchor, Apple, Atom, AudioLines, Award, BadgeCheck, Banknote, Beaker,
    Binary, Book, BookOpen, Bookmark, Box, Brain, BrainCircuit, Briefcase, Building,
    Building2, Calculator, Calendar, Camera, ChartBar, ChartLine, ChartNoAxesCombined, ChartPie, CheckCircle,
    Circle, CircleCheck, CircleHelp, CircleDot, CirclePlay, Clapperboard, ClipboardList, Clock, Cloud,
    CloudRain, Code, CodeXml, Coins, Compass, Cpu, Database, Dna, Droplet,
    Earth, Eclipse, Factory, File, FileCode, FileImage, Files, FileText, Film,
    Fingerprint, Flag, Flame, FlaskConical, Flower, Flower2, Folder, FolderOpen, Gamepad2,
    Gauge, Gem, GitBranch, Globe, GraduationCap, Grid2X2, Hammer, Hand, Heart,
    HeartPulse, History, House, Image, ImagePlus, Infinity, KeyRound, Landmark, Languages,
    Layers, Layers3, Leaf, Library, Lightbulb, Link, Link2, List, ListChecks,
    Lock, Magnet, Map, MapPin, Medal, MessageCircle, MessagesSquare, Microscope, Monitor,
    Moon, Mountain, Music, Network, Newspaper, NotebookPen, Orbit, Palette, Paperclip,
    PenTool, Pencil, PersonStanding, PieChart, Pill, Plane, Play, Podcast, Puzzle,
    Quote, Radio, Recycle, Rocket, Router, Satellite, Scale, Search, Settings,
    Shapes, Shield, ShoppingCart, SlidersHorizontal, Smartphone, Sparkles, Sprout, Square, Star,
    Sun, Swords, Target, Telescope, Terminal, Thermometer, Timer, TreeDeciduous, TrendingUp,
    Triangle, Truck, Umbrella, Users, User, Video, Volume2, Wallet, Waves,
    Wifi, Wind, Workflow, Wrench, Zap,
    type LucideIcon,
} from 'lucide-react';
import { toPascalCase } from '@/lib/utils';

// Map data names icons at runtime. Static imports keep the full Lucide catalog out of Canvas.
const mapIcons: Record<string, LucideIcon> = {
    Activity, Anchor, Apple, Atom, AudioLines, Award, BadgeCheck, Banknote, Beaker,
    Binary, Book, BookOpen, Bookmark, Box, Brain, BrainCircuit, Briefcase, Building,
    Building2, Calculator, Calendar, Camera, ChartBar, ChartLine, ChartNoAxesCombined, ChartPie, CheckCircle,
    Circle, CircleCheck, CircleHelp, CircleDot, CirclePlay, Clapperboard, ClipboardList, Clock, Cloud,
    CloudRain, Code, CodeXml, Coins, Compass, Cpu, Database, Dna, Droplet,
    Earth, Eclipse, Factory, File, FileCode, FileImage, Files, FileText, Film,
    Fingerprint, Flag, Flame, FlaskConical, Flower, Flower2, Folder, FolderOpen, Gamepad2,
    Gauge, Gem, GitBranch, Globe, GraduationCap, Grid2X2, Hammer, Hand, Heart,
    HeartPulse, History, House, Image, ImagePlus, Infinity, KeyRound, Landmark, Languages,
    Layers, Layers3, Leaf, Library, Lightbulb, Link, Link2, List, ListChecks,
    Lock, Magnet, Map, MapPin, Medal, MessageCircle, MessagesSquare, Microscope, Monitor,
    Moon, Mountain, Music, Network, Newspaper, NotebookPen, Orbit, Palette, Paperclip,
    PenTool, Pencil, PersonStanding, PieChart, Pill, Plane, Play, Podcast, Puzzle,
    Quote, Radio, Recycle, Rocket, Router, Satellite, Scale, Search, Settings,
    Shapes, Shield, ShoppingCart, SlidersHorizontal, Smartphone, Sparkles, Sprout, Square, Star,
    Sun, Swords, Target, Telescope, Terminal, Thermometer, Timer, TreeDeciduous, TrendingUp,
    Triangle, Truck, Umbrella, Users, User, Video, Volume2, Wallet, Waves,
    Wifi, Wind, Workflow, Wrench, Zap,
};

export function resolveMapIcon(name: string | null | undefined, fallback: LucideIcon): LucideIcon {
    if (!name) return fallback;
    const key = toPascalCase(name);
    return Object.hasOwn(mapIcons, key) ? mapIcons[key] : fallback;
}
