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
    {{- if not .migration }}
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
      - name: evidence
        mountPath: /srv/.turva-data/safety-files
      - name: temporary
        mountPath: /tmp
volumes:
  - name: evidence
    persistentVolumeClaim:
      claimName: {{ $root.Release.Name }}-evidence
  - name: temporary
    emptyDir:
      sizeLimit: 1Gi
{{- end -}}
