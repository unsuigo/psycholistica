document.addEventListener('DOMContentLoaded', () => {
    const header = document.querySelector('[data-header]');
    const menuButton = document.querySelector('.menu-toggle');
    const navigation = document.querySelector('.primary-navigation');
    const navLinks = [...document.querySelectorAll('.primary-navigation a')];
    const sectionNavLinks = navLinks.filter((link) => link.getAttribute('href')?.startsWith('#'));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia('(pointer: fine)').matches;

    const closeMenu = () => {
        if (!menuButton || !navigation) return;
        menuButton.setAttribute('aria-expanded', 'false');
        menuButton.setAttribute('aria-label', 'Otwórz menu');
        navigation.classList.remove('is-open');
        document.body.classList.remove('nav-open');
    };

    if (menuButton && navigation) {
        menuButton.addEventListener('click', () => {
            const willOpen = menuButton.getAttribute('aria-expanded') !== 'true';
            menuButton.setAttribute('aria-expanded', String(willOpen));
            menuButton.setAttribute('aria-label', willOpen ? 'Zamknij menu' : 'Otwórz menu');
            navigation.classList.toggle('is-open', willOpen);
            document.body.classList.toggle('nav-open', willOpen);
        });

        navLinks.forEach((link) => link.addEventListener('click', closeMenu));

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') closeMenu();
        });

        window.addEventListener('resize', () => {
            if (window.innerWidth > 900) closeMenu();
        });
    }

    let scrollTicking = false;
    const updateHeader = () => {
        header?.classList.toggle('is-scrolled', window.scrollY > 24);
        scrollTicking = false;
    };

    window.addEventListener('scroll', () => {
        if (!scrollTicking) {
            window.requestAnimationFrame(updateHeader);
            scrollTicking = true;
        }
    }, { passive: true });
    updateHeader();

    const heroSequence = document.querySelector('[data-couple-sequence]');
    const heroStage = heroSequence;
    const heroSticky = heroSequence;
    const heroCanvas = heroSequence?.querySelector('[data-couple-canvas]');

    if (heroSequence && heroStage && heroSticky && heroCanvas) {
        const context = heroCanvas.getContext('2d', { alpha: true });
        const mobileSequence = window.matchMedia('(max-width: 1100px)');
        const configs = {
            desktop: { directory: 'desktop', frameCount: 96, eagerCount: 8 },
            mobile: { directory: 'mobile', frameCount: 48, eagerCount: 6 }
        };

        let activeConfig = null;
        let activeLoader = null;
        let frames = [];
        let frameStates = [];
        let wantedFrame = 0;
        let renderedFrame = -1;
        let sectionStart = 0;
        let scrollDistance = 1;
        let drawFrameRequest = 0;
        let scrollFrameRequest = 0;
        let resizeFrameRequest = 0;
        let generation = 0;

        const frameSource = (config, index) => {
            const number = String(index + 1).padStart(4, '0');
            return `hero-sequence/${config.directory}/frame_${number}.webp`;
        };

        const nearestLoadedFrame = (target) => {
            if (frames[target]) return target;

            for (let distance = 1; distance < frames.length; distance += 1) {
                const before = target - distance;
                const after = target + distance;
                if (before >= 0 && frames[before]) return before;
                if (after < frames.length && frames[after]) return after;
            }

            return -1;
        };

        const renderFrame = () => {
            drawFrameRequest = 0;
            if (!context) return;

            const availableFrame = nearestLoadedFrame(wantedFrame);
            if (availableFrame < 0) return;

            const image = frames[availableFrame];
            const width = heroCanvas.clientWidth;
            const height = heroCanvas.clientHeight;
            if (!width || !height || !image?.naturalWidth || !image?.naturalHeight) return;

            const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
            const drawWidth = image.naturalWidth * scale;
            const drawHeight = image.naturalHeight * scale;
            const offsetX = (width - drawWidth) / 2;
            const offsetY = (height - drawHeight) / 2;

            context.clearRect(0, 0, width, height);
            context.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
            renderedFrame = availableFrame;
        };

        const scheduleRender = () => {
            if (drawFrameRequest) return;
            drawFrameRequest = window.requestAnimationFrame(renderFrame);
        };

        const resizeCanvas = () => {
            if (!context) return;

            const bounds = heroCanvas.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const pixelWidth = Math.max(1, Math.round(bounds.width * dpr));
            const pixelHeight = Math.max(1, Math.round(bounds.height * dpr));

            if (heroCanvas.width !== pixelWidth || heroCanvas.height !== pixelHeight) {
                heroCanvas.width = pixelWidth;
                heroCanvas.height = pixelHeight;
            }

            context.setTransform(dpr, 0, 0, dpr, 0, 0);
            renderedFrame = -1;
            scheduleRender();
        };

        const pumpLoader = (loader) => {
            if (loader !== activeLoader) return;

            while (loader.active < loader.concurrency && loader.queue.length) {
                const index = loader.queue.shift();
                loader.queued.delete(index);
                if (frameStates[index] === 'loaded' || frameStates[index] === 'loading') continue;

                frameStates[index] = 'loading';
                loader.active += 1;
                const image = new Image();
                image.decoding = 'async';
                image.fetchPriority = index < activeConfig.eagerCount ? 'high' : 'low';

                const finish = (loaded) => {
                    loader.active -= 1;
                    if (loader !== activeLoader || loader.generation !== generation) return;

                    if (loaded) {
                        frames[index] = image;
                        frameStates[index] = 'loaded';
                        if (index === 0) heroCanvas.classList.add('is-ready');
                        if (index === wantedFrame || renderedFrame < 0) scheduleRender();
                    } else {
                        frameStates[index] = 'error';
                    }

                    pumpLoader(loader);
                };

                image.addEventListener('load', () => finish(true), { once: true });
                image.addEventListener('error', () => finish(false), { once: true });
                image.src = frameSource(activeConfig, index);
            }
        };

        const prioritiseFrame = (index) => {
            const loader = activeLoader;
            if (!loader || frameStates[index] === 'loaded' || frameStates[index] === 'loading') return;

            if (loader.queued.has(index)) {
                const queueIndex = loader.queue.indexOf(index);
                if (queueIndex >= 0) loader.queue.splice(queueIndex, 1);
            }

            loader.queue.unshift(index);
            loader.queued.add(index);
            pumpLoader(loader);
        };

        const configureSequence = () => {
            const nextConfig = mobileSequence.matches ? configs.mobile : configs.desktop;
            if (activeConfig === nextConfig) return;

            activeConfig = nextConfig;
            generation += 1;
            frames = new Array(activeConfig.frameCount);
            frameStates = new Array(activeConfig.frameCount);
            wantedFrame = 0;
            renderedFrame = -1;
            heroCanvas.classList.remove('is-ready');

            const allFrames = Array.from({ length: activeConfig.frameCount }, (_, index) => index);
            const queue = reducedMotion ? [0] : allFrames;
            activeLoader = {
                generation,
                queue,
                queued: new Set(queue),
                active: 0,
                concurrency: reducedMotion ? 1 : 4
            };

            pumpLoader(activeLoader);
            resizeCanvas();
        };

        const measureSequence = () => {
            resizeCanvas();
        };

        const updateSequence = () => {
            scrollFrameRequest = 0;
            if (reducedMotion || !activeConfig) return;

            const bounds = heroStage.getBoundingClientRect();
            const progress = Math.min(1, Math.max(0, (window.innerHeight - bounds.top) / (window.innerHeight + bounds.height)));
            const nextFrame = Math.round(progress * (activeConfig.frameCount - 1));
            if (nextFrame === wantedFrame) return;

            wantedFrame = nextFrame;
            prioritiseFrame(wantedFrame);
            prioritiseFrame(Math.min(activeConfig.frameCount - 1, wantedFrame + 1));
            prioritiseFrame(Math.max(0, wantedFrame - 1));
            scheduleRender();
        };

        const requestSequenceUpdate = () => {
            if (scrollFrameRequest) return;
            scrollFrameRequest = window.requestAnimationFrame(updateSequence);
        };

        configureSequence();
        measureSequence();
        updateSequence();

        if (!reducedMotion) {
            window.addEventListener('scroll', requestSequenceUpdate, { passive: true });
            heroSequence.addEventListener('pointermove', (event) => {
                const bounds = heroSequence.getBoundingClientRect();
                const progress = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
                wantedFrame = Math.round(progress * (activeConfig.frameCount - 1));
                prioritiseFrame(wantedFrame);
                scheduleRender();
            });
            heroSequence.addEventListener('pointerleave', requestSequenceUpdate);
        }

        window.addEventListener('resize', () => {
            if (resizeFrameRequest) return;
            resizeFrameRequest = window.requestAnimationFrame(() => {
                resizeFrameRequest = 0;
                configureSequence();
                measureSequence();
                updateSequence();
            });
        }, { passive: true });

        mobileSequence.addEventListener?.('change', () => {
            configureSequence();
            measureSequence();
            updateSequence();
        });
    }

    document.querySelectorAll('[data-current-year]').forEach((element) => {
        element.textContent = String(new Date().getFullYear());
    });

    const revealItems = [...document.querySelectorAll('.reveal')];
    if (reducedMotion || !('IntersectionObserver' in window)) {
        revealItems.forEach((item) => item.classList.add('is-visible'));
    } else {
        const revealObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('is-visible');
                observer.unobserve(entry.target);
            });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

        revealItems.forEach((item) => revealObserver.observe(item));
    }

    const observedSections = sectionNavLinks
        .map((link) => document.querySelector(link.getAttribute('href')))
        .filter(Boolean);

    if ('IntersectionObserver' in window && observedSections.length) {
        const sectionObserver = new IntersectionObserver((entries) => {
            const visible = entries
                .filter((entry) => entry.isIntersecting)
                .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

            if (!visible) return;
            sectionNavLinks.forEach((link) => {
                link.classList.toggle('is-active', link.getAttribute('href') === `#${visible.target.id}`);
            });
        }, { rootMargin: '-20% 0px -65% 0px', threshold: [0, 0.1, 0.25] });

        observedSections.forEach((section) => sectionObserver.observe(section));
    }

    if (!reducedMotion) {
        const sun = document.querySelector('[data-sun]');
        const heroVisual = document.querySelector('[data-hero-visual]');

        if (sun && heroVisual) {
            heroVisual.addEventListener('pointermove', (event) => {
                const bounds = heroVisual.getBoundingClientRect();
                const x = (event.clientX - bounds.left) / bounds.width - 0.5;
                const y = (event.clientY - bounds.top) / bounds.height - 0.5;
                sun.style.setProperty('--sun-shift-x', `${x * 18}px`);
                sun.style.setProperty('--sun-shift-y', `${y * 14}px`);
                sun.style.setProperty('--sun-rotate', `${x * 2.5}deg`);
            });

            heroVisual.addEventListener('pointerleave', () => {
                sun.style.setProperty('--sun-shift-x', '0px');
                sun.style.setProperty('--sun-shift-y', '0px');
                sun.style.setProperty('--sun-rotate', '0deg');
            });

            sun.addEventListener('pointerdown', (event) => {
                const bounds = sun.getBoundingClientRect();
                const ripple = document.createElement('span');
                ripple.className = 'sun-ripple';
                ripple.style.left = `${event.clientX - bounds.left}px`;
                ripple.style.top = `${event.clientY - bounds.top}px`;
                sun.appendChild(ripple);
                ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
            });
        }

        const serviceVisual = document.querySelector('[data-service-visual]');
        const serviceOrb = document.querySelector('[data-service-orb]');

        if (serviceVisual && serviceOrb) {
            serviceVisual.addEventListener('pointermove', (event) => {
                const bounds = serviceVisual.getBoundingClientRect();
                const x = (event.clientX - bounds.left) / bounds.width - 0.5;
                const y = (event.clientY - bounds.top) / bounds.height - 0.5;
                serviceOrb.style.setProperty('--orb-shift-x', `${x * 16}px`);
                serviceOrb.style.setProperty('--orb-shift-y', `${y * 13}px`);
            });

            serviceVisual.addEventListener('pointerleave', () => {
                serviceOrb.style.setProperty('--orb-shift-x', '0px');
                serviceOrb.style.setProperty('--orb-shift-y', '0px');
            });
        }

        document.querySelectorAll('.service-card').forEach((card) => {
            card.addEventListener('pointermove', (event) => {
                const bounds = card.getBoundingClientRect();
                card.style.setProperty('--card-x', `${event.clientX - bounds.left}px`);
                card.style.setProperty('--card-y', `${event.clientY - bounds.top}px`);
            });
        });

        const ambientOrb = document.querySelector('[data-ambient-orb]');
        if (ambientOrb && finePointer) {
            let pointerX = -300;
            let pointerY = -300;
            let pointerFrame = 0;

            document.addEventListener('pointermove', (event) => {
                pointerX = event.clientX;
                pointerY = event.clientY;
                ambientOrb.classList.add('is-visible');

                if (pointerFrame) return;
                pointerFrame = window.requestAnimationFrame(() => {
                    ambientOrb.style.transform = `translate3d(${pointerX - 110}px, ${pointerY - 110}px, 0)`;
                    pointerFrame = 0;
                });
            }, { passive: true });

            document.documentElement.addEventListener('mouseleave', () => {
                ambientOrb.classList.remove('is-visible');
            });
        }
    }
});
