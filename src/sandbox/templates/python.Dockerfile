FROM python:3.11-slim
WORKDIR /sandbox

# Installation des dépendances Python
RUN pip install --no-cache-dir \
    requests \
    pandas \
    python-dateutil

# Le script sera copié au runtime
COPY script.py .
CMD ["python", "script.py"]
