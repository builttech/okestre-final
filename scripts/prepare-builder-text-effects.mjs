import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const defs=[
  {
    "tag": "BlurText",
    "label": "Blur Text",
    "sample": "Focus",
    "desc": "Reveal text from blur to sharp focus.",
    "extra": {
      "blur": {
        "type": "number",
        "label": "Blur (px)",
        "default": 12,
        "min": 0,
        "max": 60,
        "step": 1
      }
    },
    "css": "@keyframes OTE-effect{from{filter:blur(VARblurpx);opacity:0}to{filter:blur(0);opacity:1}}",
    "body": "<span style={{animation:anim('effect')}}>{value}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Focus"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": false
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "blur": {
        "type": "number",
        "label": "Blur (px)",
        "default": 12,
        "min": 0,
        "max": 60,
        "step": 1
      }
    },
    "id": "cs-okestreBlurText",
    "icon": "creativeOkestreBlurText",
    "width": 400,
    "height": 112,
    "palette": [
      "#8B5CF6",
      "#7C3AED"
    ]
  },
  {
    "tag": "SplitText",
    "label": "Split Text",
    "sample": "Split text",
    "desc": "Staggered reveal by grapheme, word or line.",
    "extra": {
      "split": {
        "type": "select",
        "label": "Split by",
        "default": "character",
        "options": [
          {
            "label": "character",
            "value": "character"
          },
          {
            "label": "word",
            "value": "word"
          },
          {
            "label": "line",
            "value": "line"
          }
        ]
      },
      "distance": {
        "type": "number",
        "label": "Distance",
        "default": 28,
        "min": 0,
        "max": 150,
        "step": 1
      }
    },
    "css": "@keyframes OTE-effect{from{opacity:0;transform:translateY(VARdistancepx) rotateX(-65deg)}to{opacity:1;transform:none}}",
    "body": "<span style={{display:'inline-block',perspective:600}}>{units.map((s,i)=><span key={i} style={{display:split==='line'?'block':'inline-block',whiteSpace:'pre',animation:anim('effect',i)}}>{s}</span>)}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Split text"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": false
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "stagger": {
        "type": "number",
        "label": "Stagger (s)",
        "default": 0.06,
        "min": 0,
        "max": 1,
        "step": 0.01
      },
      "split": {
        "type": "select",
        "label": "Split by",
        "default": "character",
        "options": [
          {
            "label": "character",
            "value": "character"
          },
          {
            "label": "word",
            "value": "word"
          },
          {
            "label": "line",
            "value": "line"
          }
        ]
      },
      "distance": {
        "type": "number",
        "label": "Distance",
        "default": 28,
        "min": 0,
        "max": 150,
        "step": 1
      }
    },
    "id": "cs-okestreSplitText",
    "icon": "creativeOkestreSplitText",
    "width": 400,
    "height": 112,
    "palette": [
      "#10B981",
      "#059669"
    ]
  },
  {
    "tag": "TextReveal",
    "label": "Text Reveal",
    "sample": "Reveal",
    "desc": "Reveal text using a directional clipping mask.",
    "extra": {
      "direction": {
        "type": "select",
        "label": "Direction",
        "default": "left",
        "options": [
          {
            "label": "left",
            "value": "left"
          },
          {
            "label": "right",
            "value": "right"
          },
          {
            "label": "top",
            "value": "top"
          },
          {
            "label": "bottom",
            "value": "bottom"
          }
        ]
      }
    },
    "css": "@keyframes OTE-effect{from{clip-path:VARclip}to{clip-path:inset(0)}}",
    "body": "<span style={{animation:anim('effect')}}>{value}</span>",
    "vars": {
      "clip": "({left:'inset(0 100% 0 0)',right:'inset(0 0 0 100%)',top:'inset(0 0 100% 0)',bottom:'inset(100% 0 0 0)'})[direction]||'inset(0 100% 0 0)'"
    },
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Reveal"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": false
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "direction": {
        "type": "select",
        "label": "Direction",
        "default": "left",
        "options": [
          {
            "label": "left",
            "value": "left"
          },
          {
            "label": "right",
            "value": "right"
          },
          {
            "label": "top",
            "value": "top"
          },
          {
            "label": "bottom",
            "value": "bottom"
          }
        ]
      }
    },
    "id": "cs-okestreTextReveal",
    "icon": "creativeOkestreTextReveal",
    "width": 400,
    "height": 112,
    "palette": [
      "#F59E0B",
      "#D97706"
    ]
  },
  {
    "tag": "FadeUpText",
    "label": "Fade Up Text",
    "sample": "Rise",
    "desc": "Fade and rise into position.",
    "extra": {
      "distance": {
        "type": "number",
        "label": "Distance",
        "default": 32,
        "min": 0,
        "max": 200,
        "step": 1
      }
    },
    "css": "@keyframes OTE-effect{from{transform:translateY(VARdistancepx);opacity:0}to{transform:none;opacity:1}}",
    "body": "<span style={{animation:anim('effect')}}>{value}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Rise"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": false
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "distance": {
        "type": "number",
        "label": "Distance",
        "default": 32,
        "min": 0,
        "max": 200,
        "step": 1
      }
    },
    "id": "cs-okestreFadeUpText",
    "icon": "creativeOkestreFadeUpText",
    "width": 400,
    "height": 112,
    "palette": [
      "#06B6D4",
      "#2563EB"
    ]
  },
  {
    "tag": "ScrambleText",
    "label": "Scramble Text",
    "sample": "Decode",
    "desc": "Random glyphs resolve into the original text.",
    "extra": {
      "alphabet": {
        "type": "text",
        "label": "Scramble alphabet",
        "default": "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
      }
    },
    "hooks": "const [scrambled,setScrambled]=useState(value);\n  useEffect(()=>{setScrambled(value);if(!active)return;const glyphs=Array.from(alphabet||'ABC123');let frame=0,last=0;let start=performance.now()+lag*1000;const tick=(now:number)=>{const p=Math.max(0,Math.min(1,(now-start)/(seconds*1000)));if(now-last>=45){last=now;setScrambled(chars.map((c,i)=>i<Math.floor(p*chars.length)||/\\\\s/.test(c)?c:glyphs[Math.floor(Math.random()*glyphs.length)]).join(''));}if(p<1)frame=requestAnimationFrame(tick);else if(loop){start=now+700;frame=requestAnimationFrame(tick);}else setScrambled(value);};frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);},[active,value,alphabet,seconds,lag,loop]);",
    "body": "<span>{active?scrambled:value}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Decode"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": false
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "alphabet": {
        "type": "text",
        "label": "Scramble alphabet",
        "default": "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
      }
    },
    "id": "cs-okestreScrambleText",
    "icon": "creativeOkestreScrambleText",
    "width": 400,
    "height": 112,
    "palette": [
      "#8B5CF6",
      "#7C3AED"
    ]
  },
  {
    "tag": "OkestreGradientText",
    "label": "Gradient Text",
    "sample": "Gradient",
    "desc": "Animated multicolor gradient clipped to glyphs.",
    "extra": {
      "accent": {
        "type": "color",
        "label": "Color 2",
        "default": "#38bdf8"
      },
      "accent2": {
        "type": "color",
        "label": "Color 3",
        "default": "#f472b6"
      },
      "angle": {
        "type": "number",
        "label": "Angle",
        "default": 90,
        "min": 0,
        "max": 360,
        "step": 1
      }
    },
    "css": "@keyframes OTE-effect{from{background-position:0% 50%}to{background-position:100% 50%}}",
    "body": "<span style={{backgroundImage:'linear-gradient('+angle+'deg,'+color+','+accent+','+accent2+','+color+')',backgroundSize:'250% 100%',backgroundClip:'text',WebkitTextFillColor:'transparent',animation:anim('effect')}}>{value}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Gradient"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 4,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": true
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "accent": {
        "type": "color",
        "label": "Color 2",
        "default": "#38bdf8"
      },
      "accent2": {
        "type": "color",
        "label": "Color 3",
        "default": "#f472b6"
      },
      "angle": {
        "type": "number",
        "label": "Angle",
        "default": 90,
        "min": 0,
        "max": 360,
        "step": 1
      }
    },
    "id": "cs-okestreOkestreGradientText",
    "icon": "creativeOkestreOkestreGradientText",
    "width": 400,
    "height": 112,
    "palette": [
      "#10B981",
      "#059669"
    ]
  },
  {
    "tag": "ShinyText",
    "label": "Shiny Text",
    "sample": "Shine",
    "desc": "A narrow highlight travels across the text.",
    "extra": {
      "accent": {
        "type": "color",
        "label": "Highlight",
        "default": "#ffffff"
      },
      "angle": {
        "type": "number",
        "label": "Angle",
        "default": 110,
        "min": 0,
        "max": 360,
        "step": 1
      }
    },
    "css": "@keyframes OTE-effect{from{background-position:150% 0}to{background-position:-50% 0}}",
    "body": "<span style={{backgroundImage:'linear-gradient('+angle+'deg,'+color+' 35%,'+accent+' 50%,'+color+' 65%)',backgroundSize:'250% 100%',backgroundClip:'text',WebkitTextFillColor:'transparent',animation:anim('effect')}}>{value}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Shine"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": true
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "accent": {
        "type": "color",
        "label": "Highlight",
        "default": "#ffffff"
      },
      "angle": {
        "type": "number",
        "label": "Angle",
        "default": 110,
        "min": 0,
        "max": 360,
        "step": 1
      }
    },
    "id": "cs-okestreShinyText",
    "icon": "creativeOkestreShinyText",
    "width": 400,
    "height": 112,
    "palette": [
      "#F59E0B",
      "#D97706"
    ]
  },
  {
    "tag": "AuroraText",
    "label": "Aurora Text",
    "sample": "Aurora",
    "desc": "Flowing radial color fields inside the letters.",
    "extra": {
      "accent": {
        "type": "color",
        "label": "Color 2",
        "default": "#22d3ee"
      },
      "accent2": {
        "type": "color",
        "label": "Color 3",
        "default": "#a78bfa"
      }
    },
    "css": "@keyframes OTE-effect{0%,100%{background-position:0% 0%,100% 100%,50% 50%}50%{background-position:100% 100%,0% 0%,0% 100%}}",
    "body": "<span style={{backgroundImage:'radial-gradient(ellipse at center,'+accent+',transparent 65%),radial-gradient(ellipse at center,'+accent2+',transparent 70%),linear-gradient('+color+','+color+')',backgroundSize:'200% 180%,190% 240%,100% 100%',backgroundClip:'text',WebkitTextFillColor:'transparent',animation:anim('effect')}}>{value}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Aurora"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 4,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": true
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "accent": {
        "type": "color",
        "label": "Color 2",
        "default": "#22d3ee"
      },
      "accent2": {
        "type": "color",
        "label": "Color 3",
        "default": "#a78bfa"
      }
    },
    "id": "cs-okestreAuroraText",
    "icon": "creativeOkestreAuroraText",
    "width": 400,
    "height": 112,
    "palette": [
      "#06B6D4",
      "#2563EB"
    ]
  },
  {
    "tag": "NeonText",
    "label": "Neon Text",
    "sample": "NEON",
    "desc": "Pulsing luminous glow with adjustable intensity.",
    "extra": {
      "accent": {
        "type": "color",
        "label": "Glow",
        "default": "#22d3ee"
      },
      "intensity": {
        "type": "number",
        "label": "Glow radius",
        "default": 14,
        "min": 0,
        "max": 80,
        "step": 1
      }
    },
    "css": "@keyframes OTE-effect{0%,100%{opacity:1;text-shadow:0 0 VARintensitypx VARaccent,0 0 VARdoublepx VARaccent}50%{opacity:.86;text-shadow:0 0 2px VARaccent}}",
    "vars": {
      "double": "Number(intensity)*2"
    },
    "body": "<span style={{textShadow:'0 0 '+intensity+'px '+accent,animation:anim('effect')}}>{value}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "NEON"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": true
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "accent": {
        "type": "color",
        "label": "Glow",
        "default": "#22d3ee"
      },
      "intensity": {
        "type": "number",
        "label": "Glow radius",
        "default": 14,
        "min": 0,
        "max": 80,
        "step": 1
      }
    },
    "id": "cs-okestreNeonText",
    "icon": "creativeOkestreNeonText",
    "width": 400,
    "height": 112,
    "palette": [
      "#8B5CF6",
      "#7C3AED"
    ]
  },
  {
    "tag": "OutlineText",
    "label": "Outline Text",
    "sample": "OUTLINE",
    "desc": "Outlined glyphs with adjustable stroke and optional fill.",
    "extra": {
      "accent": {
        "type": "color",
        "label": "Outline color",
        "default": "#a78bfa"
      },
      "strokeWidth": {
        "type": "number",
        "label": "Stroke width",
        "default": 1.5,
        "min": 0.25,
        "max": 12,
        "step": 0.25
      },
      "filled": {
        "type": "toggle",
        "label": "Fill text",
        "default": false
      }
    },
    "body": "<span style={{WebkitTextStroke:strokeWidth+'px '+accent,WebkitTextFillColor:filled?color:'transparent'}}>{value}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "OUTLINE"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "accent": {
        "type": "color",
        "label": "Outline color",
        "default": "#a78bfa"
      },
      "strokeWidth": {
        "type": "number",
        "label": "Stroke width",
        "default": 1.5,
        "min": 0.25,
        "max": 12,
        "step": 0.25
      },
      "filled": {
        "type": "toggle",
        "label": "Fill text",
        "default": false
      }
    },
    "id": "cs-okestreOutlineText",
    "icon": "creativeOkestreOutlineText",
    "width": 400,
    "height": 112,
    "palette": [
      "#10B981",
      "#059669"
    ]
  },
  {
    "tag": "VariableFontText",
    "label": "Variable Font",
    "sample": "Variable",
    "desc": "Animate the weight axis of a variable font; select a compatible font.",
    "extra": {
      "minWeight": {
        "type": "number",
        "label": "Minimum weight",
        "default": 200,
        "min": 100,
        "max": 900,
        "step": 100
      },
      "maxWeight": {
        "type": "number",
        "label": "Maximum weight",
        "default": 900,
        "min": 100,
        "max": 900,
        "step": 100
      }
    },
    "css": "@keyframes OTE-effect{0%,100%{font-weight:VARminWeight}50%{font-weight:VARmaxWeight}}",
    "body": "<span style={{animation:anim('effect')}}>{value}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Variable"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": true
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "minWeight": {
        "type": "number",
        "label": "Minimum weight",
        "default": 200,
        "min": 100,
        "max": 900,
        "step": 100
      },
      "maxWeight": {
        "type": "number",
        "label": "Maximum weight",
        "default": 900,
        "min": 100,
        "max": 900,
        "step": 100
      }
    },
    "id": "cs-okestreVariableFontText",
    "icon": "creativeOkestreVariableFontText",
    "width": 400,
    "height": 112,
    "palette": [
      "#F59E0B",
      "#D97706"
    ]
  },
  {
    "tag": "SpotlightText",
    "label": "Spotlight Text",
    "sample": "Spotlight",
    "desc": "A radial highlight follows the pointer across the glyphs.",
    "extra": {
      "accent": {
        "type": "color",
        "label": "Spotlight color",
        "default": "#facc15"
      },
      "radius": {
        "type": "number",
        "label": "Radius (%)",
        "default": 45,
        "min": 5,
        "max": 100,
        "step": 1
      }
    },
    "pointer": true,
    "body": "<span style={{backgroundImage:'radial-gradient(circle at '+position.x+'% '+position.y+'%, '+accent+' 0%, '+color+' '+radius+'%)',backgroundClip:'text',WebkitTextFillColor:'transparent'}}>{value}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Spotlight"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "accent": {
        "type": "color",
        "label": "Spotlight color",
        "default": "#facc15"
      },
      "radius": {
        "type": "number",
        "label": "Radius (%)",
        "default": 45,
        "min": 5,
        "max": 100,
        "step": 1
      }
    },
    "id": "cs-okestreSpotlightText",
    "icon": "creativeOkestreSpotlightText",
    "width": 400,
    "height": 112,
    "palette": [
      "#06B6D4",
      "#2563EB"
    ]
  },
  {
    "tag": "ScrollRevealText",
    "label": "Scroll Reveal",
    "sample": "Scroll",
    "desc": "Reveal each word as the element moves into the viewport.",
    "extra": {
      "distance": {
        "type": "number",
        "label": "Distance",
        "default": 24,
        "min": 0,
        "max": 150,
        "step": 1
      }
    },
    "hooks": "useEffect(()=>{if(quiet||!root.current)return;let raf=0;const measure=()=>{const b=root.current?.getBoundingClientRect();if(b)setProgress(Math.max(0,Math.min(1,(innerHeight-b.top)/Math.max(1,Math.min(innerHeight,b.height+120)))));};const update=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(measure);};measure();window.addEventListener('scroll',update,true);window.addEventListener('resize',update);return()=>{cancelAnimationFrame(raf);window.removeEventListener('scroll',update,true);window.removeEventListener('resize',update);};},[quiet]);",
    "body": "<span>{value.split(/(\\s+)/).map((word,i,a)=>{const p=quiet?1:Math.max(0,Math.min(1,progress*a.length-i));return <span key={i} style={{display:'inline-block',whiteSpace:'pre',opacity:p,transform:'translateY('+((1-p)*distance)+'px)'}}>{word}</span>})}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Scroll"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "distance": {
        "type": "number",
        "label": "Distance",
        "default": 24,
        "min": 0,
        "max": 150,
        "step": 1
      }
    },
    "id": "cs-okestreScrollRevealText",
    "icon": "creativeOkestreScrollRevealText",
    "width": 400,
    "height": 112,
    "palette": [
      "#8B5CF6",
      "#7C3AED"
    ]
  },
  {
    "tag": "MarqueeText",
    "label": "Marquee Text",
    "sample": "MARQUEE",
    "desc": "Seamless repeating horizontal or vertical text ticker.",
    "extra": {
      "direction": {
        "type": "select",
        "label": "Direction",
        "default": "left",
        "options": [
          {
            "label": "left",
            "value": "left"
          },
          {
            "label": "right",
            "value": "right"
          },
          {
            "label": "up",
            "value": "up"
          },
          {
            "label": "down",
            "value": "down"
          }
        ]
      },
      "spacing": {
        "type": "number",
        "label": "Gap (px)",
        "default": 40,
        "min": 0,
        "max": 200,
        "step": 1
      }
    },
    "css": "@keyframes OTE-effect{to{transform:VARtranslation}}",
    "vars": {
      "translation": "({left:'translateX(-50%)',right:'translateX(50%)',up:'translateY(-50%)',down:'translateY(50%)'})[direction]||'translateX(-50%)'"
    },
    "body": "<span style={{display:'flex',flexDirection:direction==='up'||direction==='down'?'column':'row',width:'max-content',maxWidth:'none',flexShrink:0,animation:anim('effect',0,true),animationTimingFunction:'linear',whiteSpace:'nowrap'}}>{Array.from({length:4},(_,i)=><span key={i} style={{padding:direction==='up'||direction==='down'?spacing/2+'px 0':'0 '+spacing/2+'px'}}>{value}</span>)}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "MARQUEE"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 4,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": true
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "direction": {
        "type": "select",
        "label": "Direction",
        "default": "left",
        "options": [
          {
            "label": "left",
            "value": "left"
          },
          {
            "label": "right",
            "value": "right"
          },
          {
            "label": "up",
            "value": "up"
          },
          {
            "label": "down",
            "value": "down"
          }
        ]
      },
      "spacing": {
        "type": "number",
        "label": "Gap (px)",
        "default": 40,
        "min": 0,
        "max": 200,
        "step": 1
      }
    },
    "id": "cs-okestreMarqueeText",
    "icon": "creativeOkestreMarqueeText",
    "width": 400,
    "height": 112,
    "palette": [
      "#10B981",
      "#059669"
    ]
  },
  {
    "tag": "WaveText",
    "label": "Wave Text",
    "sample": "WAVE",
    "desc": "A staggered sinusoidal-like wave through letters.",
    "extra": {
      "distance": {
        "type": "number",
        "label": "Amplitude",
        "default": 12,
        "min": 0,
        "max": 80,
        "step": 1
      }
    },
    "css": "@keyframes OTE-effect{0%,100%{transform:translateY(0)}25%{transform:translateY(VARnegpx)}75%{transform:translateY(VARdistancepx)}}",
    "vars": {
      "neg": "-Number(distance)"
    },
    "body": "<span>{chars.map((c,i)=><span key={i} style={{display:'inline-block',whiteSpace:'pre',animation:anim('effect',i,true)}}>{c}</span>)}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "WAVE"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": true
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "stagger": {
        "type": "number",
        "label": "Stagger (s)",
        "default": 0.06,
        "min": 0,
        "max": 1,
        "step": 0.01
      },
      "distance": {
        "type": "number",
        "label": "Amplitude",
        "default": 12,
        "min": 0,
        "max": 80,
        "step": 1
      }
    },
    "id": "cs-okestreWaveText",
    "icon": "creativeOkestreWaveText",
    "width": 400,
    "height": 112,
    "palette": [
      "#F59E0B",
      "#D97706"
    ]
  },
  {
    "tag": "ParallaxText",
    "label": "Parallax Text",
    "sample": "Depth",
    "desc": "Two text layers drift at different speeds during scroll.",
    "extra": {
      "accent": {
        "type": "color",
        "label": "Back layer",
        "default": "#64748b"
      },
      "distance": {
        "type": "number",
        "label": "Travel (px)",
        "default": 40,
        "min": 0,
        "max": 200,
        "step": 1
      }
    },
    "hooks": "useEffect(()=>{if(quiet||!root.current)return;let raf=0;const measure=()=>{const b=root.current?.getBoundingClientRect();if(b)setProgress(Math.max(-1,Math.min(1,(b.top+b.height/2-innerHeight/2)/Math.max(1,innerHeight/2))));};const update=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(measure);};measure();window.addEventListener('scroll',update,true);window.addEventListener('resize',update);return()=>{cancelAnimationFrame(raf);window.removeEventListener('scroll',update,true);window.removeEventListener('resize',update);};},[quiet]);",
    "body": "<span style={{display:'inline-grid'}}><span style={{gridArea:'1/1',color:accent,opacity:.55,transform:'translateX('+(quiet?0:progress*distance)+'px) translateY(4px)'}}>{value}</span><span style={{gridArea:'1/1',transform:'translateX('+(quiet?0:-progress*distance/2)+'px)'}}>{value}</span></span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Depth"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "accent": {
        "type": "color",
        "label": "Back layer",
        "default": "#64748b"
      },
      "distance": {
        "type": "number",
        "label": "Travel (px)",
        "default": 40,
        "min": 0,
        "max": 200,
        "step": 1
      }
    },
    "id": "cs-okestreParallaxText",
    "icon": "creativeOkestreParallaxText",
    "width": 400,
    "height": 112,
    "palette": [
      "#06B6D4",
      "#2563EB"
    ]
  },
  {
    "tag": "TextAlongPath",
    "label": "Text Along Path",
    "sample": "Along a path",
    "desc": "Text follows an editable SVG path with adjustable offset.",
    "width": 480,
    "height": 160,
    "extra": {
      "pathData": {
        "type": "text",
        "label": "SVG path (d)",
        "default": "M10 85 Q160 5 310 85"
      },
      "offset": {
        "type": "number",
        "label": "Offset (%)",
        "default": 50,
        "min": 0,
        "max": 100,
        "step": 1
      },
      "showPath": {
        "type": "toggle",
        "label": "Show path",
        "default": false
      },
      "accent": {
        "type": "color",
        "label": "Path color",
        "default": "#64748b"
      }
    },
    "css": "@keyframes OTE-effect{from{opacity:.45}to{opacity:1}}",
    "body": "<svg viewBox=\"0 0 320 110\" style={{width:'100%',height:'100%',maxHeight:'100%'}}><defs><path id={uid+'-path'} d={pathData}/></defs>{showPath&&<path d={pathData} stroke={accent} fill=\"none\"/>}<text fill={color} fontFamily={fontFamily} fontWeight={fontWeight} fontSize={fontSize/2} textAnchor=\"middle\" style={{animation:anim('effect')}}><textPath href={'#'+uid+'-path'} startOffset={offset+'%'}>{value}</textPath></text></svg>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Along a path"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": false
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "pathData": {
        "type": "text",
        "label": "SVG path (d)",
        "default": "M10 85 Q160 5 310 85"
      },
      "offset": {
        "type": "number",
        "label": "Offset (%)",
        "default": 50,
        "min": 0,
        "max": 100,
        "step": 1
      },
      "showPath": {
        "type": "toggle",
        "label": "Show path",
        "default": false
      },
      "accent": {
        "type": "color",
        "label": "Path color",
        "default": "#64748b"
      }
    },
    "id": "cs-okestreTextAlongPath",
    "icon": "creativeOkestreTextAlongPath",
    "palette": [
      "#8B5CF6",
      "#7C3AED"
    ]
  },
  {
    "tag": "NumberTicker",
    "label": "Number Ticker",
    "sample": "1.290",
    "desc": "Each digit rolls independently to the target value.",
    "extra": {
      "prefix": {
        "type": "text",
        "label": "Prefix",
        "default": ""
      },
      "suffix": {
        "type": "text",
        "label": "Suffix",
        "default": "+"
      }
    },
    "css": "@keyframes OTE-effect{from{transform:translateY(VARstart)}to{transform:translateY(VARend)}}",
    "body": "<span style={{display:'inline-flex',fontVariantNumeric:'tabular-nums',alignItems:'center'}}>{prefix}{chars.map((c,i)=>/^[0-9]$/.test(c)?<span key={i} style={{height:'1.15em',overflow:'hidden',display:'inline-block'}}><span style={{display:'flex',flexDirection:'column',transform:'translateY(-'+(Number(c)*10)+'%)',animation:active?uid+'-digit-'+c+' '+seconds+'s '+easing+' '+(lag+i*gap)+'s '+(loop?'infinite':'1')+' both':undefined}}>{Array.from({length:10},(_,n)=><span key={n} style={{height:'1.15em'}}>{n}</span>)}</span></span>:<span key={i}>{c}</span>)}{suffix}</span>",
    "accessible": "prefix+value+suffix",
    "customCss": "Array.from({length:10},(_,n)=>'@keyframes OTE-digit-'+n+'{from{transform:translateY(0)}to{transform:translateY(-'+n*10+'%)}}').join('')",
    "controls": {
      "text": {
        "type": "text",
        "label": "Number",
        "default": "1.290"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": false
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "stagger": {
        "type": "number",
        "label": "Stagger (s)",
        "default": 0.06,
        "min": 0,
        "max": 1,
        "step": 0.01
      },
      "prefix": {
        "type": "text",
        "label": "Prefix",
        "default": ""
      },
      "suffix": {
        "type": "text",
        "label": "Suffix",
        "default": "+"
      }
    },
    "id": "cs-okestreNumberTicker",
    "icon": "creativeOkestreNumberTicker",
    "width": 400,
    "height": 112,
    "palette": [
      "#10B981",
      "#059669"
    ]
  },
  {
    "tag": "AnimatedUnderline",
    "label": "Animated Underline",
    "sample": "Underline",
    "desc": "A configurable line draws beneath the text.",
    "extra": {
      "accent": {
        "type": "color",
        "label": "Underline color",
        "default": "#38bdf8"
      },
      "thickness": {
        "type": "number",
        "label": "Thickness (px)",
        "default": 3,
        "min": 1,
        "max": 20,
        "step": 1
      },
      "distance": {
        "type": "number",
        "label": "Offset (px)",
        "default": 4,
        "min": 0,
        "max": 30,
        "step": 1
      }
    },
    "css": "@keyframes OTE-effect{from{transform:scaleX(0)}to{transform:scaleX(1)}}",
    "body": "<span style={{position:'relative',paddingBottom:distance+thickness}}>{value}<span style={{position:'absolute',left:0,right:0,bottom:0,height:thickness,background:accent,transformOrigin:'left',animation:anim('effect')}}/></span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Underline"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": false
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "accent": {
        "type": "color",
        "label": "Underline color",
        "default": "#38bdf8"
      },
      "thickness": {
        "type": "number",
        "label": "Thickness (px)",
        "default": 3,
        "min": 1,
        "max": 20,
        "step": 1
      },
      "distance": {
        "type": "number",
        "label": "Offset (px)",
        "default": 4,
        "min": 0,
        "max": 30,
        "step": 1
      }
    },
    "id": "cs-okestreAnimatedUnderline",
    "icon": "creativeOkestreAnimatedUnderline",
    "width": 400,
    "height": 112,
    "palette": [
      "#F59E0B",
      "#D97706"
    ]
  },
  {
    "tag": "MarkerHighlight",
    "label": "Marker Highlight",
    "sample": "Highlight",
    "desc": "An animated marker swipes behind text.",
    "extra": {
      "accent": {
        "type": "color",
        "label": "Marker color",
        "default": "#facc15"
      },
      "coverage": {
        "type": "number",
        "label": "Height (%)",
        "default": 55,
        "min": 10,
        "max": 100,
        "step": 1
      }
    },
    "css": "@keyframes OTE-effect{from{transform:scaleX(0)}to{transform:scaleX(1)}}",
    "body": "<span style={{position:'relative',display:'inline-block',isolation:'isolate'}}><span style={{position:'absolute',left:0,right:0,bottom:'8%',height:coverage+'%',background:accent,opacity:.6,zIndex:-1,transformOrigin:'left',animation:anim('effect')}}/>{value}</span>",
    "controls": {
      "text": {
        "type": "text",
        "label": "Text",
        "default": "Highlight"
      },
      "color": {
        "type": "color",
        "label": "Color",
        "default": "#111827"
      },
      "fontSize": {
        "type": "number",
        "label": "Font size",
        "default": 48,
        "min": 8,
        "max": 240,
        "step": 1
      },
      "fontFamily": {
        "type": "text",
        "label": "Font",
        "default": "Inter, sans-serif"
      },
      "fontWeight": {
        "type": "select",
        "label": "Weight",
        "default": "700",
        "options": [
          {
            "label": "300",
            "value": "300"
          },
          {
            "label": "400",
            "value": "400"
          },
          {
            "label": "500",
            "value": "500"
          },
          {
            "label": "600",
            "value": "600"
          },
          {
            "label": "700",
            "value": "700"
          },
          {
            "label": "800",
            "value": "800"
          },
          {
            "label": "900",
            "value": "900"
          }
        ]
      },
      "letterSpacing": {
        "type": "number",
        "label": "Letter spacing",
        "default": 0,
        "min": -5,
        "max": 20,
        "step": 0.1
      },
      "duration": {
        "type": "number",
        "label": "Duration (s)",
        "default": 1.5,
        "min": 0.1,
        "max": 30,
        "step": 0.1
      },
      "delay": {
        "type": "number",
        "label": "Delay (s)",
        "default": 0,
        "min": 0,
        "max": 10,
        "step": 0.1
      },
      "trigger": {
        "type": "select",
        "label": "Trigger",
        "default": "load",
        "options": [
          {
            "label": "load",
            "value": "load"
          },
          {
            "label": "hover",
            "value": "hover"
          },
          {
            "label": "view",
            "value": "view"
          }
        ]
      },
      "loop": {
        "type": "toggle",
        "label": "Loop",
        "default": false
      },
      "easing": {
        "type": "select",
        "label": "Easing",
        "default": "ease-in-out",
        "options": [
          {
            "label": "linear",
            "value": "linear"
          },
          {
            "label": "ease",
            "value": "ease"
          },
          {
            "label": "ease-in",
            "value": "ease-in"
          },
          {
            "label": "ease-out",
            "value": "ease-out"
          },
          {
            "label": "ease-in-out",
            "value": "ease-in-out"
          }
        ]
      },
      "accent": {
        "type": "color",
        "label": "Marker color",
        "default": "#facc15"
      },
      "coverage": {
        "type": "number",
        "label": "Height (%)",
        "default": 55,
        "min": 10,
        "max": 100,
        "step": 1
      }
    },
    "id": "cs-okestreMarkerHighlight",
    "icon": "creativeOkestreMarkerHighlight",
    "width": 400,
    "height": 112,
    "palette": [
      "#06B6D4",
      "#2563EB"
    ]
  }
];
const base="import React, {useEffect,useRef,useState,useId} from 'react';\nimport {withResponsiveProps,useStaticCanvas} from '@revyme/runtime';\n\nfunction COMPONENT({DEFAULTS,...props}:any){\n  const root=useRef<HTMLDivElement>(null);\n  const uid='ote-'+useId().replace(/[^a-zA-Z0-9_-]/g,'');\n  const staticCanvas=useStaticCanvas();\n  const [reduced,setReduced]=useState(false);\n  const [entered,setEntered]=useState(false);\n  const [hover,setHover]=useState(false);\n  const [focused,setFocused]=useState(false);\n  const [progress,setProgress]=useState(0);\n  const [position,setPosition]=useState({x:50,y:50});\n  const quiet=staticCanvas||reduced;\n  const active=!quiet && (trigger==='hover' ? hover||focused : trigger==='view' ? entered : true);\n  const value=String(text??'');\n  const seconds=Math.max(0.1,Number(duration)||1);\n  const lag=Math.max(0,Number(delay)||0);\n  const gap=Math.max(0,Number(stagger)||0);\n  const chars=typeof Intl.Segmenter==='function' ? Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(value),s=>s.segment) : Array.from(value);\n  const units=split==='word'?value.split(/(\\s+)/):split==='line'?value.split('\\n'):chars;\n  const anim=(name:string,i=0,repeat=loop)=>active?uid+'-'+name+' '+seconds+'s '+easing+' '+(lag+i*gap)+'s '+(repeat?'infinite':'1')+' both':undefined;\n  useEffect(()=>{\n    const mq=window.matchMedia('(prefers-reduced-motion: reduce)');\n    const sync=()=>setReduced(mq.matches);\n    sync();mq.addEventListener('change',sync);\n    return ()=>mq.removeEventListener('change',sync);\n  },[]);\n  useEffect(()=>{\n    const el=root.current;\n    if(!el||quiet)return;\n    if(typeof IntersectionObserver==='undefined'){setEntered(true);return;}\n    const observer=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){setEntered(true);observer.disconnect();}},{threshold:0.05});\n    observer.observe(el);return ()=>observer.disconnect();\n  },[quiet]);\n  EFFECT_HOOKS\n  const base:React.CSSProperties={fontFamily,fontSize:Number(fontSize),fontWeight,color,letterSpacing:Number(letterSpacing),lineHeight:1.15,whiteSpace:'pre-wrap',textAlign:'center',maxWidth:'100%'};\n  const keyframes=CSS;\n  return <div {...props} ref={root} data-okestre-text-effect=\"KIND\" onPointerEnter={()=>setHover(true)} onPointerLeave={()=>{setHover(false);setPosition({x:50,y:50});}} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} onPointerMove={e=>{if(POINTER && !quiet){const b=e.currentTarget.getBoundingClientRect();setPosition({x:100*(e.clientX-b.left)/Math.max(1,b.width),y:100*(e.clientY-b.top)/Math.max(1,b.height)});}}}\n    style={{position:'relative',display:'flex',alignItems:'center',justifyContent:'center',overflow:'hidden',...props.style}}>\n    <style>{keyframes.replaceAll('OTE',uid)}</style>\n    <div aria-hidden=\"true\" style={{...base,width:'100%',display:'flex',alignItems:'center',justifyContent:'center',minWidth:0}}>BODY</div>\n    <span style={{position:'absolute',width:1,height:1,padding:0,overflow:'hidden',clip:'rect(0,0,0,0)',whiteSpace:'nowrap'}}>{ACCESSIBLE}</span>\n  </div>;\n}\nexport default withResponsiveProps(COMPONENT);\n";
const dir='src/code/project/default-code-components/';
const changes=new Map();
function edit(rel,needle,replacement){
 const file=path.join(root,rel);const s=changes.get(file)??fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
 if(s.includes(replacement)&&process.argv.includes('--refresh'))return;
 if(s.split(needle).length!==2)throw Error('Text effects contract changed: '+rel+' '+needle);
 changes.set(file,s.replace(needle,()=>replacement));
}
const generated=[];
const previews=[];
const allDefaults={duration:1.5,delay:0,stagger:0,trigger:'load',loop:false,easing:'ease-in-out',split:'character'};
for(const d of defs){
 // The catalogue is fixed; expose only the controls that influence each preset.
 if(d.tag==='ScrambleText'){
   d.hooks=d.hooks.replaceAll('\\\\s','\\s');
   delete d.controls.easing;
 }
 if(d.tag==='WaveText'||d.tag==='MarqueeText')d.body=d.body.replace("anim('effect',i,true)","anim('effect',i)").replace("anim('effect',0,true)","anim('effect')");
 if(d.tag==='MarqueeText'){
   delete d.controls.easing;
   d.body=d.body.replace('Array.from({length:4}', 'Array.from({length:quiet?1:4}');
 }
 const defaults={...allDefaults,...Object.fromEntries(Object.entries(d.controls).map(([k,v])=>[k,v.default]))};
 let css=d.customCss||JSON.stringify(d.css||'').replace(/VAR([a-zA-Z0-9]+?)(px|(?=[; }]))/g,(_,name,unit)=>'"+String('+((d.vars||{})[name]||name)+')+"'+(unit||''));
 let body=base.replaceAll('COMPONENT',d.tag).replace('DEFAULTS',Object.entries(defaults).map(([k,v])=>k+'='+JSON.stringify(v)).join(',')).replace('EFFECT_HOOKS',()=>d.hooks||'').replace('CSS;',()=>css+';').replace('KIND',d.tag).replace('POINTER',String(!!d.pointer)).replace('BODY',()=>d.body).replace('ACCESSIBLE',d.accessible||'value');
 const header="'use client';\n/** @label "+JSON.stringify(d.label)+" */\n/** @comment "+JSON.stringify(d.desc)+" */\n/** @defaultWidth "+d.width+" */\n/** @defaultHeight "+d.height+" */\n/** @controls "+JSON.stringify(d.controls,null,2)+" */\n";
 body=body.replace('ref={root} data-okestre-text-effect','ref={root} tabIndex={props.tabIndex??(!quiet&&trigger==="hover"?0:undefined)} data-okestre-text-effect');
 generated.push([d.tag,header+body]);
 // Use the very same renderer for animated tile previews; no project runtime dependency.
 const preview=body.replace("import React, {useEffect,useRef,useState,useId} from 'react';\nimport {withResponsiveProps,useStaticCanvas} from '@revyme/runtime';","").replace('export default withResponsiveProps('+d.tag+');','');
 previews.push(preview+'\nexport function '+d.icon+'(){return <'+d.tag+' text='+JSON.stringify(d.sample)+' fontSize={15} color="var(--text-primary)" duration={2} loop={true} trigger="load" style={{width:"100%",height:"100%",pointerEvents:"none"}}/>;}');
}
changes.set(path.join(root,dir+'OkestreTextEffects.ts'),'// Generated Okestre text-effect code component templates.\nexport const OKESTRE_TEXT_EFFECTS: [string,string][] = '+JSON.stringify(generated.map(([tag,source])=>['components/'+tag+'.tsx',source]),null,2)+';\n');
changes.set(path.join(root,'src/shared/insert-items/okestre-text-effect-previews.tsx'),"import React,{useEffect,useRef,useState,useId} from 'react';\nconst useStaticCanvas=()=>false;\n"+previews.join('\n'));
edit('src/code/project/project-fs.ts',"import { LEGACY_INPUT_SELECT_COMPONENT }","import { OKESTRE_TEXT_EFFECTS } from './default-code-components/OkestreTextEffects';\nimport { LEGACY_INPUT_SELECT_COMPONENT }");
edit('src/code/project/project-fs.ts',"const BUILT_IN_COMPONENTS: [string, string][] = [","const BUILT_IN_COMPONENTS: [string, string][] = [\n  ...OKESTRE_TEXT_EFFECTS,");
edit('src/shared/insert-items/element-data.ts',"const TEXT_EFFECTS_ITEMS: InsertItem[] = [","const TEXT_EFFECTS_ITEMS: InsertItem[] = [\n"+defs.map(d=>'  '+JSON.stringify({id:d.id,name:d.label,iconKey:d.icon,gradientColors:d.palette})+',').join('\n'));
edit('src/canvas/drag/toolbar-item-config.ts',"  'cs-morphingText':","  "+defs.map(d=>JSON.stringify(d.id)+': '+JSON.stringify({tag:d.tag,width:d.width,height:d.height})+',').join('\n  ')+"\n  'cs-morphingText':");
edit('src/shared/insert-items/element-icons.tsx',"import React from 'react';","import React from 'react';\nimport * as OkestreTextEffectPreviews from './okestre-text-effect-previews';");
edit('src/shared/insert-items/element-icons.tsx',"export const ELEMENT_ICON_MAP: Record<string, React.FC> = {","export const ELEMENT_ICON_MAP: Record<string, React.FC> = {\n  ...OkestreTextEffectPreviews,");
edit('src/editor/left-toolbar/panels/insert/index.tsx',"    <div\n      onPointerDown={handlePointerDown}\n      className=\"flex flex-col items-center gap-2 p-4", "    <div\n      data-toolbar-item={item.id}\n      onPointerDown={handlePointerDown}\n      className=\"flex flex-col items-center gap-2 p-4");
for(const [file,s] of changes)fs.writeFileSync(file,s);
console.log('Okestre: '+defs.length+' text effects registered');
