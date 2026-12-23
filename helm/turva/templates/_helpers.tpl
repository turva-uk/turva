{{- /*
A pod running Turva's web image. `serves` adds the port and readiness probe
of a pod that answers requests. `evidence` mounts the safety files; a pod
that reads none, such as the scanner watch, leaves them out, since ADR 0008
holds every pod that touches the evidence to the same locking rules.
*/ -}}
{{- define "turva.webPod" -}}
{{- $root := .root -}}
automountServiceAccountToken: false
terminationGracePeriodSeconds: 120
securityContext:
  runAsNonRoot: true
  runAsUser: 1000
  runAsGroup: 1000
  fsGroup: 1000
  seccompProfile:
    type: RuntimeDefault
containers:
  - name: web
    image: {{ printf "localhost/turva-web:%s" $root.Values.imageTag | quote }}
    imagePullPolicy: Never
    command: {{ .command | toJson }}
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities:
        drop: [ALL]
    envFrom:
      - configMapRef:
          name: {{ $root.Release.Name }}-web
    env:
      - name: SECRET_KEY
        valueFrom:
          secretKeyRef:
            name: {{ $root.Values.existingSecret }}
            key: SECRET_KEY
      - name: DB_PASSWORD
        valueFrom:
          secretKeyRef:
            name: {{ $root.Values.existingSecret }}
            key: DB_PASSWORD
      # Required: Django refuses to start without someone to tell when the
      # malware scanner would stop uploads (ADR 0013).
      - name: SCANNER_ALERT_EMAILS
        valueFrom:
          secretKeyRef:
            name: {{ $root.Values.existingSecret }}
            key: SCANNER_ALERT_EMAILS
      # Required: Django refuses to start the SMTP backend without a host and
      # a sending address. A provider's own sending domain is account-specific,
      # so it stays out of the repository.
      - name: SMTP_HOST
        valueFrom:
          secretKeyRef:
            name: {{ $root.Values.existingSecret }}
            key: SMTP_HOST
      - name: SMTP_USER
        valueFrom:
          secretKeyRef:
            name: {{ $root.Values.existingSecret }}
            key: SMTP_USER
      - name: SMTP_PASSWORD
        valueFrom:
          secretKeyRef:
            name: {{ $root.Values.existingSecret }}
            key: SMTP_PASSWORD
      - name: SMTP_FROM_ADDRESS
        valueFrom:
          secretKeyRef:
            name: {{ $root.Values.existingSecret }}
            key: SMTP_FROM_ADDRESS
    {{- if .serves }}
    ports:
      - containerPort: 8000
    readinessProbe:
      httpGet:
        path: /healthz/
        port: 8000
        httpHeaders:
          - name: Host
            value: {{ $root.Values.host | quote }}
          - name: X-Forwarded-Proto
            value: https
      periodSeconds: 5
    {{- end }}
    resources:
      requests:
        cpu: 200m
        memory: 512Mi
      limits:
        memory: 4Gi
    volumeMounts:
      {{- if .evidence }}
      - name: evidence
        mountPath: /srv/.turva-data/safety-files
      {{- end }}
      - name: temporary
        mountPath: /tmp
volumes:
  {{- if .evidence }}
  - name: evidence
    persistentVolumeClaim:
      claimName: {{ $root.Release.Name }}-evidence
  {{- end }}
  - name: temporary
    emptyDir:
      sizeLimit: 1Gi
{{- end -}}
