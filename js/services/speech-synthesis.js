/**
 * speech-synthesis.js - Administrador de Síntesis de Voz (Text-to-Speech)
 * Sistema de Matrícula Accesible UTP
 * WCAG 2.1 AAA: Feedback auditivo en lenguaje natural
 */

import { accessibilityManager } from "./accessibility.js";

class SpeechSynthesisManager {
  constructor() {
    this.synth = window.speechSynthesis || null;
    this.voices = [];
    this.selectedVoice = null;
    this.isEnabled = true;
    this.lastSpokenText = "";
    this.isPausedState = false;
    this.recognitionController = null;
    this.activeUtterances = new Set();

    // Opciones de velocidad de narración (WCAG 2.1 AAA: Control de ritmo de habla)
    this.speedOptions = [
      { rate: 0.8, label: "Lenta", shortLabel: "0.8x", icon: "🐢" },
      { rate: 1.0, label: "Normal", shortLabel: "1.0x", icon: "⚡" },
      { rate: 1.25, label: "Rápida", shortLabel: "1.25x", icon: "🚀" },
      { rate: 1.5, label: "Muy Rápida", shortLabel: "1.5x", icon: "🔥" },
      { rate: 2.0, label: "Máxima (2x)", shortLabel: "2.0x", icon: "⚡⚡" }
    ];

    let savedSpeed = 1.0;
    try {
      const stored = localStorage.getItem("utp_voice_speed");
      if (stored) savedSpeed = parseFloat(stored);
    } catch (e) {}

    const matchedIndex = this.speedOptions.findIndex(o => Math.abs(o.rate - savedSpeed) < 0.05);
    this.currentSpeedIndex = matchedIndex >= 0 ? matchedIndex : 1;
    this.playbackRate = this.speedOptions[this.currentSpeedIndex].rate;

    this.initVoices();
  }

  setRecognitionController(controller) {
    this.recognitionController = controller;
  }

  initVoices() {
    if (!this.synth) {
      console.warn("SpeechSynthesis API no está soportada en este navegador.");
      return;
    }

    const loadVoices = () => {
      this.voices = this.synth.getVoices();
      // Priorizar voces en español (Perú, Latinoamérica, España)
      this.selectedVoice =
        this.voices.find(v => v.lang === "es-PE") ||
        this.voices.find(v => v.lang === "es-419") ||
        this.voices.find(v => v.lang.startsWith("es-")) ||
        this.voices.find(v => v.lang.includes("es")) ||
        this.voices[0] ||
        null;
    };

    loadVoices();
    if (this.synth.onvoiceschanged !== undefined) {
      this.synth.onvoiceschanged = loadVoices;
    }
  }

  /**
   * Narrar un texto en lenguaje natural sin eco ni bucle infinito
   * @param {string} text - Texto a pronunciar (máximo 1 o 2 oraciones)
   * @param {boolean} interrupt - Si es true, cancela el habla anterior
   * @param {Function} onEndCallback - Callback al finalizar
   */
  speak(text, interrupt = true, onEndCallback = null) {
    if (!this.isEnabled || !this.synth) {
      // De todos modos anunciarlo por lector de pantalla
      accessibilityManager.announcePolite(text);
      if (typeof onEndCallback === "function") {
        try { onEndCallback(); } catch (e) { console.error(e); }
      }
      return;
    }

    // Descongelar el motor de voz de Chrome si se quedó en pausa
    if (this.synth.paused) {
      try { this.synth.resume(); } catch (e) {}
    }

    if (interrupt) {
      this.cancelImmediate();
    }

    // Asegurar selección de voz actualizada en caso de carga diferida por el navegador
    if (!this.selectedVoice && this.synth) {
      this.voices = this.synth.getVoices();
      if (this.voices && this.voices.length > 0) {
        this.selectedVoice =
          this.voices.find(v => v.lang === "es-PE") ||
          this.voices.find(v => v.lang === "es-419") ||
          this.voices.find(v => v.lang.startsWith("es-")) ||
          this.voices.find(v => v.lang.includes("es")) ||
          null;
      }
    }

    this.lastSpokenText = text;

    // Anunciar también en la región accesible ARIA Live
    accessibilityManager.announcePolite(text);

    // Pausar temporalmente el reconocimiento para eliminar eco y auto-escucha
    if (this.recognitionController && typeof this.recognitionController.pauseForSpeaking === "function") {
      this.recognitionController.pauseForSpeaking();
    }

    let callbackExecuted = false;
    const executeCallback = () => {
      if (!callbackExecuted) {
        callbackExecuted = true;
        if (typeof onEndCallback === "function") {
          try { onEndCallback(); } catch (e) { console.error(e); }
        }
      }
    };

    try {
      const utterance = new SpeechSynthesisUtterance(text);
      if (this.selectedVoice) {
        try { utterance.voice = this.selectedVoice; } catch (e) {}
      }
      utterance.lang = "es-PE";
      utterance.rate = (typeof this.playbackRate === "number" && this.playbackRate > 0) ? this.playbackRate : 1.0;
      utterance.pitch = 1.0;

      // Mantener referencia global para evitar que el recolector de basura de Chrome corte la locución
      window._activeSpeechUtterances = window._activeSpeechUtterances || new Set();
      window._activeSpeechUtterances.add(utterance);

      utterance.onend = () => {
        this.isPausedState = false;
        this.updateAudioIndicator(false);
        if (window._activeSpeechUtterances) {
          window._activeSpeechUtterances.delete(utterance);
        }
        // Reactivar reconocimiento tras finalizar el habla
        if (this.recognitionController && typeof this.recognitionController.resumeAfterSpeaking === "function") {
          this.recognitionController.resumeAfterSpeaking();
        }
        executeCallback();
      };

      utterance.onerror = (e) => {
        this.isPausedState = false;
        this.updateAudioIndicator(false);
        if (window._activeSpeechUtterances) {
          window._activeSpeechUtterances.delete(utterance);
        }
        if (this.recognitionController && typeof this.recognitionController.resumeAfterSpeaking === "function") {
          this.recognitionController.resumeAfterSpeaking();
        }
        if (e.error !== "canceled" && e.error !== "interrupted") {
          console.warn("Aviso en SpeechSynthesis:", e);
        }
        executeCallback();
      };

      const doSpeak = () => {
        if (!this.synth || !this.isEnabled) {
          executeCallback();
          return;
        }
        if (this.synth.paused) {
          try { this.synth.resume(); } catch (e) {}
        }
        this.updateAudioIndicator(true);
        this.synth.speak(utterance);
      };

      // Si se interrumpió audio anterior, dar 35ms para que Chrome complete el flush del buffer
      if (interrupt) {
        setTimeout(doSpeak, 35);
      } else {
        doSpeak();
      }
    } catch (err) {
      console.warn("Error al emitir voz:", err);
      executeCallback();
    }
  }

  pause() {
    if (this.synth && this.synth.speaking && !this.isPausedState) {
      this.synth.pause();
      this.isPausedState = true;
      this.updateAudioIndicator(false);
      accessibilityManager.announcePolite("Narración pausada");
      if (this.recognitionController && typeof this.recognitionController.resumeAfterSpeaking === "function") {
        this.recognitionController.resumeAfterSpeaking();
      }
    }
  }

  resume() {
    if (this.synth && this.isPausedState) {
      if (this.recognitionController && typeof this.recognitionController.pauseForSpeaking === "function") {
        this.recognitionController.pauseForSpeaking();
      }
      this.synth.resume();
      this.isPausedState = false;
      this.updateAudioIndicator(true);
      accessibilityManager.announcePolite("Narración reanudada");
    }
  }

  togglePause() {
    if (this.isPausedState) {
      this.resume();
    } else {
      this.pause();
    }
  }

  /**
   * Cancelación inmediata sin encolamiento ni latencia (WCAG 1.4.2)
   */
  cancelImmediate() {
    if (!this.synth) return;
    try {
      if (this.synth.paused) {
        this.synth.resume();
      }
      this.synth.cancel();
    } catch (e) {}
    if (this.activeUtterances) {
      this.activeUtterances.clear();
    }
    if (window._activeSpeechUtterances) {
      window._activeSpeechUtterances.clear();
    }
    this.isPausedState = false;
    this.updateAudioIndicator(false);
  }

  stop() {
    if (this.synth) {
      this.cancelImmediate();
      if (this.recognitionController && typeof this.recognitionController.resumeAfterSpeaking === "function") {
        this.recognitionController.resumeAfterSpeaking();
      }
    }
  }

  repeatLast() {
    if (this.lastSpokenText) {
      this.speak(this.lastSpokenText, true);
    } else {
      this.speak("No hay ninguna narración previa.", true);
    }
  }

  toggleEnabled() {
    this.isEnabled = !this.isEnabled;
    if (!this.isEnabled) {
      this.stop();
      accessibilityManager.playEarcon("cancel");
      accessibilityManager.announcePolite("Voz silenciada");
    } else {
      if (this.synth && this.synth.paused) {
        try { this.synth.resume(); } catch (e) {}
      }
      accessibilityManager.playEarcon("success");
      accessibilityManager.announcePolite("Voz activada");
      this.speak("Voz del sistema activada.", true);
    }

    this.updateSpeedUI();
    return this.isEnabled;
  }

  /**
   * Modifica la velocidad de reproducción del habla (WCAG 2.1 AAA)
   * @param {number|string} targetRateOrLabel
   * @param {boolean} announce
   */
  setSpeed(targetRateOrLabel, announce = true) {
    let newIndex = -1;
    if (typeof targetRateOrLabel === "number") {
      newIndex = this.speedOptions.findIndex(o => Math.abs(o.rate - targetRateOrLabel) < 0.05);
      if (newIndex === -1 && targetRateOrLabel >= 0 && targetRateOrLabel < this.speedOptions.length) {
        newIndex = targetRateOrLabel;
      }
    } else if (typeof targetRateOrLabel === "string") {
      const s = targetRateOrLabel.toLowerCase();
      newIndex = this.speedOptions.findIndex(o => o.label.toLowerCase().includes(s) || o.shortLabel.includes(s));
    }

    if (newIndex >= 0) {
      this.currentSpeedIndex = newIndex;
      this.playbackRate = this.speedOptions[newIndex].rate;
      try {
        localStorage.setItem("utp_voice_speed", this.playbackRate.toString());
      } catch (e) {}
      this.updateSpeedUI();
      const current = this.speedOptions[this.currentSpeedIndex];
      if (announce) {
        this.speak(`Velocidad de voz ajustada a ${current.label}, ${current.shortLabel}.`, true);
      }
      return true;
    }
    return false;
  }

  /**
   * Alterna secuencialmente entre las velocidades disponibles (0.8x -> 1.0x -> 1.25x -> 0.8x)
   */
  cycleSpeed() {
    this.currentSpeedIndex = (this.currentSpeedIndex + 1) % this.speedOptions.length;
    this.playbackRate = this.speedOptions[this.currentSpeedIndex].rate;
    try {
      localStorage.setItem("utp_voice_speed", this.playbackRate.toString());
    } catch (e) {}
    this.updateSpeedUI();
    const current = this.speedOptions[this.currentSpeedIndex];
    this.speak(`Velocidad de voz: ${current.label}, ${current.shortLabel}.`, true);
    return current;
  }

  /**
   * Sincroniza el estado visual del botón de voz y velocidad en la interfaz
   */
  updateSpeedUI() {
    const current = this.speedOptions[this.currentSpeedIndex];

    // 1. Botón de velocidad de voz en la barra inferior persistente
    const cycleBtn = document.getElementById("btn-cycle-voice-speed");
    if (cycleBtn) {
      cycleBtn.setAttribute("aria-label", `Velocidad de voz actual: ${current.label} (${current.shortLabel}). Presione para alternar velocidad o use Alt + V.`);
      cycleBtn.setAttribute("title", `Velocidad de voz: ${current.label} (${current.shortLabel}) [Alt + V]`);
      cycleBtn.innerHTML = `<span aria-hidden="true">${current.icon}</span> <span class="voice-speed-label-full">${current.shortLabel} ${current.label}</span><span class="voice-speed-label-short">${current.shortLabel}</span>`;
    }

    // 2. Mantener estado correcto del botón silenciador
    const ttsBtn = document.getElementById("btn-toggle-tts");
    if (ttsBtn) {
      ttsBtn.setAttribute("aria-pressed", this.isEnabled ? "true" : "false");
      ttsBtn.innerHTML = this.isEnabled
        ? `<span aria-hidden="true">🔊</span> <span class="tts-label-full">Voz: Activa</span><span class="tts-label-short">Voz</span>`
        : `<span aria-hidden="true">🔇</span> <span class="tts-label-full">Voz: Mute</span><span class="tts-label-short">Mute</span>`;
      ttsBtn.classList.toggle("active", this.isEnabled);
    }
  }

  updateAudioIndicator(isSpeaking) {
    const indicator = document.getElementById("tts-status-indicator");
    if (indicator) {
      indicator.style.display = isSpeaking ? "inline-flex" : "none";
    }
  }

  /**
   * Generar narración accesible y detallada de la composición del horario armado
   * Narra los cursos, horarios, sección, docente, costo en créditos y el siguiente curso.
   * @param {Array} cursosMatriculados
   * @param {string|null} diaFiltro
   */
  generarNarracionHorario(cursosMatriculados, diaFiltro = null) {
    if (!cursosMatriculados || cursosMatriculados.length === 0) {
      return "No tienes materias inscritas en tu horario armado. Regresa al catálogo para agregar cursos.";
    }

    const totalCreditos = cursosMatriculados.reduce((sum, c) => sum + c.creditos, 0);

    if (diaFiltro) {
      const diaNorm = diaFiltro.toLowerCase();
      const cursosDelDia = [];

      cursosMatriculados.forEach(c => {
        c.bloques.forEach(b => {
          if (b.dia.toLowerCase().includes(diaNorm)) {
            cursosDelDia.push(`${c.nombre}, sección ${c.seccion}, de ${b.inicio} a ${b.fin} en aula ${c.aula} con el docente ${c.docente}`);
          }
        });
      });

      if (cursosDelDia.length === 0) {
        return `El día ${diaFiltro} no tienes clases programadas.`;
      }

      return `El ${diaFiltro} tienes ${cursosDelDia.length} ${cursosDelDia.length === 1 ? "clase" : "clases"}: ${cursosDelDia.join(". Y ") + "."}`;
    }

    // Narración detallada de la composición del horario armado
    const partes = [];
    partes.push(`Composición de tu horario armado: Tienes ${cursosMatriculados.length} ${cursosMatriculados.length === 1 ? "curso" : "cursos"} con un costo total de ${totalCreditos} créditos.`);

    cursosMatriculados.forEach((curso, index) => {
      let detalle = `Curso ${index + 1}: ${curso.nombre}, cuesta ${curso.creditos} créditos. Horario: ${curso.diasHorario}. Sección: ${curso.seccion}, turno ${curso.turno}. Docente: ${curso.docente}. Aula: ${curso.aula}.`;
      
      const siguienteCurso = cursosMatriculados[index + 1];
      if (siguienteCurso) {
        detalle += ` Siguiente curso: ${siguienteCurso.nombre}, que costaría ${siguienteCurso.creditos} créditos.`;
      } else {
        detalle += ` Este es el último curso de tu horario armado.`;
      }
      partes.push(detalle);
    });

    partes.push(`Total del horario: ${totalCreditos} créditos de 22 permitidos.`);
    return partes.join(" ");
  }
}

export const speechSynthesisManager = new SpeechSynthesisManager();
