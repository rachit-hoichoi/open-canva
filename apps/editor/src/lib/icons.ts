import {
  Accessibility, Activity, AlarmClock, Anchor, Apple, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, AtSign, Award,
  Baby, Balloon, Banknote, Bath, BatteryFull, Bed, Beer, Bell, Bike, Bird, BookOpen, Bookmark, Brain, Briefcase, Brush, Bug, Building2, Bus,
  Cake, Calendar, Camera, Car, Cat, ChartColumn, ChartPie, Check, CircleAlert, CircleCheck, CircleQuestionMark, CircleX, Clipboard, ClipboardList,
  Clock, Cloud, CloudRain, CloudSnow, Code, Coffee, Coins, Compass, Cookie, Cpu, CreditCard, Crown, CupSoda,
  Database, Dog, Download, Droplet, Dumbbell, ExternalLink, Eye, Factory, FileText, Film, Filter, Fish, Flag, Flame, Flower2, Folder, Frown,
  Gamepad2, Gem, Gift, Glasses, Globe, GraduationCap, Hammer, Hand, Handshake, Headphones, Heart, Hospital, Hourglass, House,
  IceCreamCone, Info, Key, Keyboard, Lamp, Landmark, Laptop, Laugh, Leaf, Lightbulb, Link, Lock,
  Mail, Map as MapIcon, MapPin, Medal, Megaphone, Meh, MessageCircle, MessageSquare, Mic, Minus, Monitor, Moon, Mountain, Mouse, Music, Newspaper,
  Package, Palette, PartyPopper, Pause, PawPrint, Pencil, PenTool, Percent, Phone, PiggyBank, Pill, Pizza, Plane, Play, Plug, Plus, Printer,
  QrCode, Quote, Radio, Rainbow, Receipt, Recycle, RefreshCw, Rocket, Ruler, School, Scissors, Search, Send, Server, Settings, Share2, ShieldCheck,
  Ship, Shirt, ShoppingBag, ShoppingCart, Smartphone, Smile, Snowflake, Sofa, Sparkles, Sprout, Star, Stethoscope, Store, Sun, Syringe,
  Tablet, Tag, Target, Terminal, Thermometer, ThumbsDown, ThumbsUp, Timer, TrainFront, TreePine, TrendingDown, TrendingUp, TriangleAlert, Trophy,
  Truck, Tv, Umbrella, Upload, User, UserPlus, Users, Utensils, Video, Volume2, Wallet, Watch, Waves, Wifi, Wind, Wine, Wrench, X, Zap,
  type LucideIcon,
} from "lucide-react";
import type { VectorPath } from "@open-canva/core";

/** Line icons to put on a page, by subject. The words are what someone might search for. */
export const ICONS: { title: string; items: [name: string, icon: LucideIcon, words?: string][] }[] = [
  { title: "Business", items: [
    ["Briefcase", Briefcase, "work job"], ["Handshake", Handshake, "deal partner"], ["Target", Target, "goal aim"], ["Growth", TrendingUp, "trending up increase"],
    ["Decline", TrendingDown, "trending down decrease"], ["Column chart", ChartColumn, "graph"], ["Pie chart", ChartPie, "graph"], ["Activity", Activity, "pulse health"],
    ["Megaphone", Megaphone, "marketing announce"], ["Lightbulb", Lightbulb, "idea"], ["Brain", Brain, "think mind"], ["Rocket", Rocket, "launch start"],
    ["Newspaper", Newspaper, "news press"], ["Clipboard", Clipboard], ["Checklist", ClipboardList, "tasks clipboard"], ["Document", FileText, "file page"],
    ["Folder", Folder, "file"], ["Calendar", Calendar, "date event"], ["Clock", Clock, "time"], ["Hourglass", Hourglass, "time wait"], ["Stopwatch", Timer, "timer time"], ["Alarm", AlarmClock, "time wake"],
  ] },
  { title: "Money and shopping", items: [
    ["Shopping cart", ShoppingCart, "buy shop"], ["Shopping bag", ShoppingBag, "buy shop"], ["Store", Store, "shop"], ["Card", CreditCard, "pay credit"], ["Wallet", Wallet, "pay money"],
    ["Banknote", Banknote, "cash money pay"], ["Coins", Coins, "cash money"], ["Piggy bank", PiggyBank, "save money"], ["Receipt", Receipt, "bill"], ["Tag", Tag, "price label"],
    ["Percent", Percent, "sale discount"], ["Package", Package, "box delivery"], ["Truck", Truck, "delivery van"], ["Gift", Gift, "present"], ["Gem", Gem, "diamond jewel"],
  ] },
  { title: "People and feelings", items: [
    ["Person", User, "user profile"], ["People", Users, "team group"], ["Add person", UserPlus, "invite user"], ["Baby", Baby, "child"], ["Smile", Smile, "happy face"],
    ["Laugh", Laugh, "happy face"], ["Neutral", Meh, "face"], ["Frown", Frown, "sad face"], ["Heart", Heart, "love like"], ["Star", Star, "favourite rating"], ["Thumbs up", ThumbsUp, "like yes"],
    ["Thumbs down", ThumbsDown, "dislike no"], ["Hand", Hand, "stop wave"], ["Accessibility", Accessibility, "wheelchair"], ["Trophy", Trophy, "win award"], ["Medal", Medal, "win award"],
    ["Rosette", Award, "win prize"], ["Crown", Crown, "king queen"], ["Party", PartyPopper, "celebrate"], ["Cake", Cake, "birthday"], ["Balloon", Balloon, "party birthday"], ["Sparkles", Sparkles, "magic new"],
  ] },
  { title: "Contact and media", items: [
    ["Email", Mail, "mail letter"], ["Phone", Phone, "call"], ["At sign", AtSign, "email"], ["Speech bubble", MessageCircle, "chat message"], ["Chat", MessageSquare, "message"], ["Send", Send, "paper plane"],
    ["Bell", Bell, "alert notify"], ["Link", Link, "chain web"], ["Share", Share2], ["Globe", Globe, "web world"], ["Wifi", Wifi, "internet"], ["QR code", QrCode, "scan"],
    ["Camera", Camera, "photo"], ["Video", Video, "camera film"], ["Film", Film, "movie cinema"], ["Music", Music, "note song"], ["Headphones", Headphones, "music listen"], ["Microphone", Mic, "record podcast"],
    ["Speaker", Volume2, "sound volume"], ["Television", Tv, "screen"], ["Radio", Radio, "broadcast"], ["Game", Gamepad2, "controller play"], ["Play", Play], ["Pause", Pause], ["Quote", Quote, "speech"],
  ] },
  { title: "Places and travel", items: [
    ["House", House, "home"], ["Building", Building2, "office"], ["Factory", Factory, "industry"], ["Hospital", Hospital, "health"], ["School", School, "learn"], ["Landmark", Landmark, "bank museum"],
    ["Location", MapPin, "map pin place"], ["Map", MapIcon], ["Compass", Compass, "direction"], ["Plane", Plane, "flight travel"], ["Car", Car, "drive"], ["Train", TrainFront], ["Bus", Bus], ["Bicycle", Bike, "cycle"],
    ["Ship", Ship, "boat"], ["Anchor", Anchor, "boat sea"], ["Flag", Flag], ["Mountain", Mountain, "hike"],
  ] },
  { title: "Nature and weather", items: [
    ["Sun", Sun, "summer day"], ["Moon", Moon, "night"], ["Cloud", Cloud], ["Rain", CloudRain, "cloud"], ["Snow", CloudSnow, "winter cloud"], ["Snowflake", Snowflake, "winter cold"], ["Wind", Wind], ["Rainbow", Rainbow],
    ["Umbrella", Umbrella, "rain"], ["Thermometer", Thermometer, "temperature"], ["Flame", Flame, "fire hot"], ["Water", Droplet, "drop"], ["Waves", Waves, "sea water"], ["Leaf", Leaf, "eco green"], ["Tree", TreePine, "forest"],
    ["Flower", Flower2, "plant"], ["Sprout", Sprout, "plant grow"], ["Recycle", Recycle, "eco green"], ["Dog", Dog, "pet"], ["Cat", Cat, "pet"], ["Bird", Bird], ["Fish", Fish], ["Beetle", Bug, "insect bug"], ["Paw", PawPrint, "pet"],
  ] },
  { title: "Food and home", items: [
    ["Coffee", Coffee, "cup drink tea"], ["Cutlery", Utensils, "eat restaurant food"], ["Pizza", Pizza], ["Apple", Apple, "fruit"], ["Wine", Wine, "drink glass"], ["Beer", Beer, "drink"], ["Soft drink", CupSoda, "soda"],
    ["Ice cream", IceCreamCone, "dessert"], ["Cookie", Cookie, "biscuit"], ["Bed", Bed, "sleep hotel"], ["Sofa", Sofa, "couch"], ["Bath", Bath, "bathroom"], ["Lamp", Lamp, "light"], ["Shirt", Shirt, "clothes"],
    ["Glasses", Glasses], ["Watch", Watch, "time"], ["Dumbbell", Dumbbell, "gym exercise"], ["Stethoscope", Stethoscope, "doctor health"], ["Pill", Pill, "medicine"], ["Syringe", Syringe, "vaccine medicine"],
  ] },
  { title: "Learning and craft", items: [
    ["Book", BookOpen, "read learn"], ["Bookmark", Bookmark, "save"], ["Graduation", GraduationCap, "school learn"], ["Pencil", Pencil, "write edit"], ["Pen", PenTool, "design"], ["Palette", Palette, "art paint colour"],
    ["Brush", Brush, "art paint"], ["Scissors", Scissors, "cut"], ["Ruler", Ruler, "measure"], ["Hammer", Hammer, "build tool"], ["Wrench", Wrench, "fix tool"],
  ] },
  { title: "Technology", items: [
    ["Mobile phone", Smartphone, "device"], ["Tablet", Tablet, "device"], ["Laptop", Laptop, "computer"], ["Monitor", Monitor, "computer screen"], ["Keyboard", Keyboard], ["Mouse", Mouse, "computer"], ["Printer", Printer],
    ["Code", Code, "program"], ["Terminal", Terminal, "program"], ["Chip", Cpu, "processor computer"], ["Server", Server], ["Database", Database, "data"], ["Battery", BatteryFull, "power"], ["Plug", Plug, "power electric"], ["Lightning", Zap, "power electric fast"],
    ["Settings", Settings, "gear cog"], ["Key", Key, "lock"], ["Lock", Lock, "secure"], ["Shield", ShieldCheck, "secure safe"], ["Eye", Eye, "see view"],
  ] },
  { title: "Signs", items: [
    ["Tick", Check, "check yes done"], ["Cross", X, "no close"], ["Tick in circle", CircleCheck, "check yes done"], ["Cross in circle", CircleX, "no close"], ["Exclamation", CircleAlert, "alert warning"], ["Information", Info], ["Question", CircleQuestionMark, "help"],
    ["Warning", TriangleAlert, "alert danger"], ["Plus", Plus, "add"], ["Minus", Minus, "remove"], ["Arrow right", ArrowRight, "next"], ["Arrow left", ArrowLeft, "back"], ["Arrow up", ArrowUp], ["Arrow down", ArrowDown], ["Arrow up right", ArrowUpRight],
    ["Refresh", RefreshCw, "reload"], ["Download", Download], ["Upload", Upload], ["Open", ExternalLink, "link"], ["Search", Search, "find"], ["Filter", Filter],
  ] },
];

/** The outlines of a drawn icon. Every shape becomes a path, which is all a vector element holds. */
export function pathsOf(svg: SVGSVGElement): VectorPath[] {
  const out: VectorPath[] = [];
  for (const node of svg.querySelectorAll("path,circle,ellipse,line,rect,polyline,polygon")) {
    const n = (name: string) => Number(node.getAttribute(name) ?? 0);
    const d = outline(node, n);
    if (!d) continue;
    out.push(node.getAttribute("fill") === "currentColor" ? { d, fill: "currentColor", stroke: "currentColor" } : { d });
  }
  return out;
}

function outline(node: Element, n: (name: string) => number): string | null {
  switch (node.tagName) {
    case "path": return node.getAttribute("d");
    case "line": return `M${n("x1")} ${n("y1")}L${n("x2")} ${n("y2")}`;
    case "circle":
    case "ellipse": {
      const rx = n("rx") || n("r"), ry = n("ry") || n("r"), x = n("cx"), y = n("cy");
      return `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;
    }
    case "rect": {
      const x = n("x"), y = n("y"), w = n("width"), h = n("height"), r = Math.min(n("rx") || n("ry"), w / 2, h / 2);
      if (!r) return `M${x} ${y}h${w}v${h}h${-w}Z`;
      const a = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
      return `M${x + r} ${y}h${w - 2 * r}${a(r, r)}v${h - 2 * r}${a(-r, r)}h${2 * r - w}${a(-r, -r)}v${2 * r - h}${a(r, -r)}Z`;
    }
    case "polyline":
    case "polygon": {
      const pts = (node.getAttribute("points") ?? "").trim().split(/[\s,]+/);
      if (pts.length < 4) return null;
      const pairs = pts.reduce<string[]>((acc, v, i) => (i % 2 ? [...acc.slice(0, -1), `${acc[acc.length - 1]} ${v}`] : [...acc, v]), []);
      return `M${pairs.join("L")}${node.tagName === "polygon" ? "Z" : ""}`;
    }
    default: return null;
  }
}
