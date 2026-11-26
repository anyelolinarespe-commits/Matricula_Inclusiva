/**
 * app.js - Orquestador Principal de la Aplicación
 * Sistema de Matrícula Accesible UTP (WCAG 2.1 AAA)
 */

import { accessibilityManager } from "./services/accessibility.js";
import { speechSynthesisManager } from "./services/speech-synthesis.js";
import { speechRecognitionManager } from "./services/speech-recognition.js";
import { helpModalManager } from "./services/help-modal.js";
import { CURSOS_CATALOGO } from "./data/mock-data.js";
import { LoginView } from "./views/login-view.js";
import { MatriculaView } from "./views/matricula-view.js";
import { HorarioView } from "./views/horario-view.js";

class App {
  constructor() {
    this.container = document.getElementById("contenido-principal") || document.getElementById("main-app-container");
    this.state = {
      isLoggedIn: false,
      currentView: "login", // "login" | "matricula" | "horario"
      // Cursos 1 (4 cr) y 2 (3 cr) preseleccionados = 7 / 22 Créditos iniciales como solicita el ejemplo
      cursosMatriculados: [CURSOS_CATALOGO[0], CURSOS_CATALOGO[1]]
    };
    this.activeViewInstance = null;
    this.helpModalManager = helpModalManager;

    this.init();
  }

  init() {
    this.helpModalManager.init();
    this.setupGlobalAccessibilityControls();
    this.setupGlobalKeyboardShortcuts();
    this.setupSpeechRecognitionPipeline();

    // Renderizar la vista inicial
    this.navigateTo("login");
  }

  setupGlobalAccessibilityControls() {
    // Botones de escalado tipográfico
    const btnScaleNormal = document.getElementById("btn-scale-normal");
    const btnScalePlus = document.getElementById("btn-scale-plus");
    const btnScaleMax = document.getElementById("btn-scale-max");
    const btnToggleContrast = document.getElementById("btn-toggle-contrast");

    if (btnScaleNormal) {
      btnScaleNormal.addEventListener("click", () => accessibilityManager.setFontScaleIndex(0));
    }
    if (btnScalePlus) {
      btnScalePlus.addEventListener("click", () => accessibilityManager.setFontScaleIndex(1));
    }
    if (btnScaleMax) {
      btnScaleMax.addEventListener("click", () => accessibilityManager.setFontScaleIndex(2));
    }
    if (btnToggleContrast) {
      btnToggleContrast.addEventListener("click", () => accessibilityManager.toggleHighContrast());
    }

    // Botones de la barra de estado del Asistente
    const btnToggleAssistant = document.getElementById("btn-toggle-assistant");
    const btnToggleTts = document.getElementById("btn-toggle-tts");

    if (btnToggleAssistant) {
      btnToggleAssistant.addEventListener("click", () => {
        speechRecognitionManager.toggle();
      });
    }

    if (btnToggleTts) {
      btnToggleTts.addEventListener("click", () => {
        // Silenciar o reactivar el narrador de voz
        speechSynthesisManager.toggleEnabled();
      });
    }

    // Botón de velocidad de voz en la barra persistente
    const btnCycleVoiceSpeed = document.getElementById("btn-cycle-voice-speed");
    if (btnCycleVoiceSpeed) {
      btnCycleVoiceSpeed.addEventListener("click", () => {
        // Al presionar el botón de velocidad, cicla: 0.8x -> 1.0x -> 1.25x -> 1.5x -> 2.0x
        speechSynthesisManager.cycleSpeed();
      });
    }

    // Inicializar visualmente botón de voz con velocidad activa
    speechSynthesisManager.updateSpeedUI();

    // Botón Centro de Ayuda global
    const btnOpenHelp = document.getElementById("btn-open-help");
    if (btnOpenHelp) {
      btnOpenHelp.addEventListener("click", () => {
        this.helpModalManager.open("voice", true);
      });
    }

    // Botón Cerrar Sesión global
    const btnGlobalLogout = document.getElementById("btn-global-logout");
    if (btnGlobalLogout) {
      btnGlobalLogout.addEventListener("click", () => {
        this.logout();
      });
    }

    // Botón alternador del panel de ajustes móviles (A- / A+ y sonido)
    const btnToggleQuickTools = document.getElementById("btn-toggle-quick-tools");
    const quickToolsDrawer = document.getElementById("accessibility-tools-drawer");
    if (btnToggleQuickTools && quickToolsDrawer) {
      btnToggleQuickTools.addEventListener("click", (e) => {
        e.stopPropagation();
        const isExpanded = btnToggleQuickTools.getAttribute("aria-expanded") === "true";
        btnToggleQuickTools.setAttribute("aria-expanded", String(!isExpanded));
        quickToolsDrawer.classList.toggle("open", !isExpanded);
        btnToggleQuickTools.classList.toggle("active", !isExpanded);
        accessibilityManager.playEarcon("nav");
      });

      // Cerrar al hacer clic fuera del panel en móvil
      document.addEventListener("click", (e) => {
        if (quickToolsDrawer.classList.contains("open") && !quickToolsDrawer.contains(e.target) && !btnToggleQuickTools.contains(e.target)) {
          quickToolsDrawer.classList.remove("open");
          btnToggleQuickTools.classList.remove("active");
          btnToggleQuickTools.setAttribute("aria-expanded", "false");
        }
      });
    }

    // Descongelar motor de audio de Chrome en cualquier interacción del usuario
    document.addEventListener("click", () => {
      if (window.speechSynthesis && window.speechSynthesis.paused) {
        try { window.speechSynthesis.resume(); } catch (e) {}
      }
    }, { passive: true });
  }

  setupGlobalKeyboardShortcuts() {
    window.addEventListener("keydown", (e) => {
      // Control de interrupción inmediato por tecla Escape (WCAG 1.4.2)
      if (e.key === "Escape") {
        e.preventDefault();
        window.speechSynthesis.cancel();
        speechSynthesisManager.stop();
        const quickToolsDrawer = document.getElementById("accessibility-tools-drawer");
        const btnToggleQuickTools = document.getElementById("btn-toggle-quick-tools");
        if (quickToolsDrawer && quickToolsDrawer.classList.contains("open")) {
          quickToolsDrawer.classList.remove("open");
          if (btnToggleQuickTools) {
            btnToggleQuickTools.classList.remove("active");
            btnToggleQuickTools.setAttribute("aria-expanded", "false");
            btnToggleQuickTools.focus();
          }
          return;
        }
        if (this.helpModalManager && this.helpModalManager.isOpen()) {
          this.helpModalManager.close();
          return;
        }
        accessibilityManager.announcePolite("Narración detenida");
        return;
      }

      // Ignorar ciertas teclas si el foco está en un campo editable o botón interactivo
      const isInput = ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName);
      const isButton = document.activeElement && (document.activeElement.tagName === "BUTTON" || document.activeElement.getAttribute("role") === "button" || document.activeElement.getAttribute("role") === "tab");
      const isModalOpen = this.helpModalManager && this.helpModalManager.isOpen();

      // Atajo Barra Espaciadora: Push-to-Talk solo cuando no se está en un botón, input o modal
      if (e.code === "Space" && !isInput && !isButton && !isModalOpen) {
        e.preventDefault();
        speechRecognitionManager.toggle();
        return;
      }

      // Atajos con Alt (Estándar de Accesibilidad)
      if (e.altKey) {
        if (e.key === "p" || e.key === "P") {
          e.preventDefault();
          speechSynthesisManager.togglePause();
        } else if (e.key === "r" || e.key === "R") {
          e.preventDefault();
          if (this.state.currentView === "horario") {
            this.activeViewInstance.autoNarrarHorarioCompleto();
          } else {
            speechSynthesisManager.repeatLast();
          }
        } else if (e.key === "h" || e.key === "H") {
          e.preventDefault();
          if (this.state.currentView === "horario") {
            this.activeViewInstance.narrarDia("hoy");
          }
        } else if (e.key === "m" || e.key === "M") {
          // Atajo global obligatorio WCAG: Alt + M para alternar asistente
          e.preventDefault();
          speechRecognitionManager.toggle();
        } else if (e.key === "c" || e.key === "C") {
          e.preventDefault();
          accessibilityManager.toggleHighContrast();
        } else if (e.key === "v" || e.key === "V") {
          // Atajo global para alternar velocidad de voz
          e.preventDefault();
          speechSynthesisManager.cycleSpeed();
        } else if (e.key === "a" || e.key === "A") {
          e.preventDefault();
          this.helpModalManager.toggle();
        } else if (e.key === "Enter") {
          e.preventDefault();
          if (this.state.currentView === "matricula") {
            this.activeViewInstance.confirmarMatricula();
          }
        } else if (e.key === "1") {
          e.preventDefault();
          accessibilityManager.setFontScaleIndex(0);
        } else if (e.key === "2") {
          e.preventDefault();
          accessibilityManager.setFontScaleIndex(1);
        } else if (e.key === "3") {
          e.preventDefault();
          accessibilityManager.setFontScaleIndex(2);
        }
      }
    });
  }

  setupSpeechRecognitionPipeline() {
    speechRecognitionManager.onCommand(({ action, payload, view }) => {
      console.log(`[Comando Ejecutado]: ${action} (${payload}) en vista ${view}`);

      // Comandos de gestión del Centro de Ayuda
      if (action === "AYUDA") {
        this.helpModalManager.open("voice", true);
        return;
      }
      if (action === "CERRAR_AYUDA") {
        this.helpModalManager.close();
        return;
      }
      if (action === "VER_COMANDOS_VOZ") {
        this.helpModalManager.switchTab("voice", true);
        return;
      }
      if (action === "VER_COMANDOS_TECLAS") {
        this.helpModalManager.switchTab("keys", true);
        return;
      }
      if (action === "PREGUNTA_AYUDA") {
        this.helpModalManager.responderPregunta(payload, true);
        return;
      }

      if (action === "CERRAR_SESION") {
        this.logout();
        return;
      }

      if (this.activeViewInstance && typeof this.activeViewInstance.handleVoiceCommand === "function") {
        this.activeViewInstance.handleVoiceCommand(action, payload);
      }
    });

    // Iniciar reconocimiento de voz automáticamente si está soportado
    setTimeout(() => {
      speechRecognitionManager.start();
    }, 800);
  }

  logout() {
    this.state.isLoggedIn = false;
    speechSynthesisManager.stop();
    window.speechSynthesis.cancel();
    accessibilityManager.playEarcon("cancel");
    accessibilityManager.announceAssertive("Sesión cerrada. Regresando a la pantalla de ingreso.");
    speechSynthesisManager.speak("Sesión cerrada exitosamente.", true);
    this.navigateTo("login", { fromLogout: true });
  }

  navigateTo(viewName, options = {}) {
    this.state.currentView = viewName;
    speechRecognitionManager.setCurrentView(viewName);

    // Cancelar narraciones previas al cambiar de pantalla
    speechSynthesisManager.stop();

    // Actualizar visibilidad del botón de Cerrar Sesión en la barra global
    const btnGlobalLogout = document.getElementById("btn-global-logout");
    if (btnGlobalLogout) {
      btnGlobalLogout.style.display = this.state.isLoggedIn ? "inline-flex" : "none";
    }

    if (viewName === "login") {
      this.activeViewInstance = new LoginView(this.container, () => {
        this.state.isLoggedIn = true;
        // Pre-cargar los dos primeros cursos de la malla del estudiante autenticado (7 créditos iniciales)
        this.state.cursosMatriculados = [CURSOS_CATALOGO[0], CURSOS_CATALOGO[1]];
        this.navigateTo("matricula");
      }, options.fromLogout || false);
      this.activeViewInstance.render();
    } else if (viewName === "matricula") {
      this.activeViewInstance = new MatriculaView(
        this.container,
        this.state,
        () => this.navigateTo("horario"),
        () => this.logout()
      );
      this.activeViewInstance.render();
      accessibilityManager.setFocus("matricula-heading");
      // Narración obligatoria de bienvenida, lugar, créditos y opciones al ingresar
      this.activeViewInstance.narrarBienvenidaIngreso();
    } else if (viewName === "horario") {
      this.activeViewInstance = new HorarioView(
        this.container,
        this.state,
        () => this.navigateTo("matricula"),
        () => this.logout()
      );
      this.activeViewInstance.render();
      accessibilityManager.setFocus("horario-heading");
    }
  }

  narrarAyudaGlobal() {
    let msg = `Estás en la pantalla ${this.state.currentView}. `;
    if (this.state.currentView === "login") {
      msg += "Diga 'dictar código', 'ingresar', 'solicitar pin' o use la tecla Enter para acceder.";
    } else if (this.state.currentView === "matricula") {
      msg += "Diga 'seleccionar 1', 'quitar 1', 'filtrar turno mañana', 'leer pantalla' o 'confirmar matrícula'.";
    } else if (this.state.currentView === "horario") {
      msg += "Diga 'narrar todo', 'qué me toca el lunes', 'pausar', 'repetir', 'descargar horario' o 'volver'.";
    }
    msg += " Atajos: Espacio para activar voz, Alt más P para pausar, Alt más C para alto contraste.";
    speechSynthesisManager.speak(msg, true);
  }
}

// Inicializar la aplicación una vez cargado el DOM
document.addEventListener("DOMContentLoaded", () => {
  window.utpApp = new App();
});
